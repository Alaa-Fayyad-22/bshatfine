using Bshatfine.Application.Abstractions;
using Bshatfine.Application.Common;
using Bshatfine.Application.Dtos;
using Bshatfine.Application.Security;
using Bshatfine.Domain.Common;
using Bshatfine.Domain.Entities;
using Bshatfine.Domain.Enums;
using Bshatfine.Domain.Exceptions;

namespace Bshatfine.Application.Services;

public class CouncilTermService(
    ICouncilTermRepository repository,
    ICouncilRepository council,
    IAuditLogger audit)
{
    private const string SecondOpenCouncil =
        "Only one council can be in office (without an end year). Give the current council an end year, or use \"Start a new council term\".";

    // ---------- Reading ----------

    public async Task<List<CouncilTermDto>> GetPublishedAsync(string lang, CancellationToken ct)
    {
        var language = EnumParsing.ParseName<Language>(lang, "language");
        var terms = await repository.GetPublishedAsync(ct);

        // The council in office with no saved members shows the CouncilMembers table:
        // ONE extra query for the whole list, only when needed
        var needsCurrent = terms.Any(IsOpenWithoutMembers);
        var current = needsCurrent ? await council.GetActiveAsync(ct) : [];

        return terms.Select(t => ToDto(t, language, IsOpenWithoutMembers(t) ? current : null)).ToList();
    }

    public async Task<List<AdminCouncilTermDto>> GetAllForAdminAsync(CancellationToken ct) =>
        (await repository.GetAllAsync(ct)).Select(ToAdminDto).ToList();

    public async Task<AdminCouncilTermDto?> GetForAdminAsync(Guid id, CancellationToken ct)
    {
        var term = await repository.GetByIdAsync(id, ct);
        return term is null ? null : ToAdminDto(term);
    }

    // ---------- Changes ----------

    // New terms start hidden
    public async Task<AdminCouncilTermDto> CreateAsync(CreateCouncilTermRequest request, CancellationToken ct)
    {
        if (request.EndYear is null && !request.IsCommittee && await repository.GetOpenCouncilAsync(ct) is not null)
            throw new DomainException(SecondOpenCouncil);

        var term = CouncilTerm.Create(
            Values(request.StartYear, request.EndYear, request.IsCommittee, request.PresidentAr, request.PresidentEn, request.NoteAr, request.NoteEn),
            Achievements(request.Achievements), Members(request.Members));
        repository.Add(term);
        await repository.SaveChangesAsync(ct);

        await audit.LogAsync(new AuditEvent(AuditActions.CouncilTermCreated, "CouncilTerm", term.Id.ToString()), ct);
        return ToAdminDto(term);
    }

    public async Task<AdminCouncilTermDto?> UpdateAsync(Guid id, UpdateCouncilTermRequest request, CancellationToken ct)
    {
        if (request.Version is not { } version)
            throw new DomainException("The version is required. Reload the page and try again.");

        var term = await repository.GetByIdAsync(id, ct);
        if (term is null)
            return null;

        if (request.EndYear is null && !request.IsCommittee
            && await repository.GetOpenCouncilAsync(ct) is { } open && open.Id != id)
            throw new DomainException(SecondOpenCouncil);

        repository.SetExpectedVersion(term, version);
        term.Update(
            Values(request.StartYear, request.EndYear, request.IsCommittee, request.PresidentAr, request.PresidentEn, request.NoteAr, request.NoteEn),
            Achievements(request.Achievements), Members(request.Members));
        await repository.SaveChangesAsync(ct);

        await audit.LogAsync(new AuditEvent(AuditActions.CouncilTermUpdated, "CouncilTerm", id.ToString()), ct);
        return ToAdminDto(term);
    }

    public async Task<AdminCouncilTermDto?> PublishAsync(Guid id, bool publish, CancellationToken ct)
    {
        var term = await repository.GetByIdAsync(id, ct);
        if (term is null)
            return null;

        if (publish) term.Publish(); else term.Unpublish();
        await repository.SaveChangesAsync(ct);

        var action = publish ? AuditActions.CouncilTermPublished : AuditActions.CouncilTermUnpublished;
        await audit.LogAsync(new AuditEvent(action, "CouncilTerm", id.ToString()), ct);
        return ToAdminDto(term);
    }

    public async Task<bool> DeleteAsync(Guid id, CancellationToken ct)
    {
        var term = await repository.GetByIdAsync(id, ct);
        if (term is null)
            return false;

        repository.Remove(term); // achievements and members go with it (cascade)
        await repository.SaveChangesAsync(ct);

        await audit.LogAsync(new AuditEvent(AuditActions.CouncilTermDeleted, "CouncilTerm", id.ToString()), ct);
        return true;
    }

    // ---------- Election day ----------

    // 1. Copies the current council members into the outgoing term (unless it already has a list)
    // 2. Closes the outgoing term with end year = the new start year
    // 3. Opens the new term (published if the old one was)
    // All in one transaction: either everything happens or nothing does.
    public async Task<AdminCouncilTermDto> StartNewTermAsync(StartNewTermRequest request, CancellationToken ct)
    {
        if (request.StartYear is not { } start)
            throw new DomainException("The start year of the new council is required.");

        CouncilTerm? created = null;

        await repository.RunInTransactionAsync(async () =>
        {
            var open = await repository.GetOpenCouncilAsync(ct);
            if (open is not null)
            {
                if (start < open.StartYear)
                    throw new DomainException($"The new council cannot start before the current one ({open.StartYear}).");

                List<MemberValues> members;
                var presidentAr = open.PresidentAr;
                var presidentEn = open.PresidentEn;

                if (open.Members.Count > 0)
                {
                    // Already typed in by hand: keep it
                    members = open.OrderedMembers.Select(m => new MemberValues(m.NameAr, m.NameEn, m.RoleAr, m.RoleEn)).ToList();
                }
                else
                {
                    // Snapshot of the council table: members, and its head as the president
                    var active = await council.GetActiveAsync(ct);
                    members = active.Select(m => new MemberValues(m.NameAr, m.NameEn, m.PositionAr, m.PositionEn)).ToList();
                    if (active.FirstOrDefault() is { } head)
                    {
                        presidentAr = head.NameAr;
                        presidentEn = head.NameEn;
                    }
                }

                // Runs in BOTH cases: close the outgoing term
                open.Update(
                    new CouncilTermValues(open.StartYear, start, false, presidentAr, presidentEn, open.NoteAr, open.NoteEn),
                    open.OrderedAchievements.Select(a => new AchievementValues(a.TextAr, a.TextEn)).ToList(),
                    members);

                await repository.SaveChangesAsync(ct); // closed first, so the "one open council" rule is never broken // closed first, so the "one open council" rule is never broken
            }

            created = CouncilTerm.Create(
                new CouncilTermValues(start, null, false, request.PresidentAr, request.PresidentEn, null, null), [], []);
            if (open?.IsPublished == true)
                created.Publish();
            repository.Add(created);
            await repository.SaveChangesAsync(ct);
        }, ct);

        await audit.LogAsync(new AuditEvent(AuditActions.CouncilTermStarted, "CouncilTerm", created!.Id.ToString()), ct);
        return ToAdminDto(created);
    }

    // ---------- Helpers ----------

    private static bool IsOpenWithoutMembers(CouncilTerm t) => t.EndYear is null && !t.IsCommittee && t.Members.Count == 0;

    private static CouncilTermValues Values(int? start, int? end, bool committee, string? presAr, string? presEn, string? noteAr, string? noteEn) =>
        new(start, end, committee, presAr, presEn, noteAr, noteEn);

    private static List<AchievementValues> Achievements(List<AchievementInput>? items) =>
        (items ?? []).Select(a => new AchievementValues(a.TextAr, a.TextEn)).ToList();

    private static List<MemberValues> Members(List<MemberInput>? items) =>
        (items ?? []).Select(m => new MemberValues(m.NameAr, m.NameEn, m.RoleAr, m.RoleEn)).ToList();

    // English page: English if filled in, otherwise Arabic
    private static string Pick(Language l, string ar, string? en) => l == Language.En ? en ?? ar : ar;
    private static string? PickOptional(Language l, string? ar, string? en) => l == Language.En ? en ?? ar : ar;

    private static CouncilTermDto ToDto(CouncilTerm t, Language l, List<CouncilMember>? currentCouncil)
    {
        var head = currentCouncil?.FirstOrDefault();

        return new(t.Id, t.StartYear, t.EndYear, t.IsCommittee,
            head is not null ? Pick(l, head.NameAr, head.NameEn) : Pick(l, t.PresidentAr, t.PresidentEn),
            PickOptional(l, t.NoteAr, t.NoteEn),
            t.OrderedAchievements.Select(a => Pick(l, a.TextAr, a.TextEn)).ToList(),
            currentCouncil is not null
                ? currentCouncil.Select(m => new CouncilTermMemberDto(Pick(l, m.NameAr, m.NameEn), PickOptional(l, m.PositionAr, m.PositionEn))).ToList()
                : t.OrderedMembers.Select(m => new CouncilTermMemberDto(Pick(l, m.NameAr, m.NameEn), PickOptional(l, m.RoleAr, m.RoleEn))).ToList());
    }

    private static AdminCouncilTermDto ToAdminDto(CouncilTerm t) =>
        new(t.Id, t.StartYear, t.EndYear, t.IsCommittee,
            t.PresidentAr, t.PresidentEn, t.NoteAr, t.NoteEn,
            t.IsPublished, t.CreatedAt, t.UpdatedAt, t.Version,
            t.OrderedAchievements.Select(a => new AchievementDto(a.TextAr, a.TextEn)).ToList(),
            t.OrderedMembers.Select(m => new MemberDto(m.NameAr, m.NameEn, m.RoleAr, m.RoleEn)).ToList());
}