using Bshatfine.Domain.Common;
using Bshatfine.Domain.Exceptions;

namespace Bshatfine.Domain.Entities;

// One period of the municipality: an elected council, or a committee that ran alongside one.
// Shown in order of StartYear; achievements and members are saved together with it.
public class CouncilTerm
{
    public const int PresidentMaxLength = 150;
    public const int NoteMaxLength = 500;
    public const int MaxAchievements = 30;
    public const int MaxMembers = 40;
    public const int FirstYear = 1900;

    private readonly List<CouncilTermAchievement> _achievements = [];
    private readonly List<CouncilTermMember> _members = [];

    public Guid Id { get; private set; }
    public int StartYear { get; private set; }
    public int? EndYear { get; private set; }          // null = still in office ("today")
    public bool IsCommittee { get; private set; }      // e.g. the popular committees, shown as a branch
    public string PresidentAr { get; private set; } = string.Empty;
    public string? PresidentEn { get; private set; }
    public string? NoteAr { get; private set; }
    public string? NoteEn { get; private set; }
    public bool IsPublished { get; private set; }
    public DateTime CreatedAt { get; private set; }
    public DateTime? UpdatedAt { get; private set; }
    public uint Version { get; private set; } // concurrency (PostgreSQL xmin)

    public IReadOnlyCollection<CouncilTermAchievement> Achievements => _achievements;
    public IReadOnlyCollection<CouncilTermMember> Members => _members;
    public IReadOnlyList<CouncilTermAchievement> OrderedAchievements => _achievements.OrderBy(a => a.Position).ToList();
    public IReadOnlyList<CouncilTermMember> OrderedMembers => _members.OrderBy(m => m.Position).ToList();

    private CouncilTerm() { } // for EF Core

    // New terms start hidden
    public static CouncilTerm Create(CouncilTermValues values,
        IReadOnlyList<AchievementValues> achievements, IReadOnlyList<MemberValues> members)
    {
        var term = new CouncilTerm { Id = Guid.CreateVersion7(), CreatedAt = Clock.UtcNow };
        term.Apply(values);
        term.ReplaceAchievements(achievements);
        term.ReplaceMembers(members);
        return term;
    }

    public void Update(CouncilTermValues values,
        IReadOnlyList<AchievementValues> achievements, IReadOnlyList<MemberValues> members)
    {
        Apply(values);
        ReplaceAchievements(achievements);
        ReplaceMembers(members);
        UpdatedAt = Clock.UtcNow;
    }

    public void Publish()
    {
        if (IsPublished) return;
        IsPublished = true;
        UpdatedAt = Clock.UtcNow;
    }

    public void Unpublish()
    {
        if (!IsPublished) return;
        IsPublished = false;
        UpdatedAt = Clock.UtcNow;
    }

    // ---------- Helpers ----------

    private void Apply(CouncilTermValues values)
    {
        var lastYear = Clock.UtcNow.Year + 1;
        if (values.StartYear is not { } start || start < FirstYear || start > lastYear)
            throw new DomainException($"The start year must be between {FirstYear} and {lastYear}.");
        if (values.EndYear is { } end && (end < start || end > lastYear))
            throw new DomainException($"The end year must be between the start year and {lastYear}, or empty for \"today\".");

        StartYear = start;
        EndYear = values.EndYear;
        IsCommittee = values.IsCommittee;
        PresidentAr = RequiredText(values.PresidentAr, "Arabic president name", PresidentMaxLength);
        PresidentEn = OptionalText(values.PresidentEn, "English president name", PresidentMaxLength);
        NoteAr = OptionalText(values.NoteAr, "Arabic note", NoteMaxLength);
        NoteEn = OptionalText(values.NoteEn, "English note", NoteMaxLength);
    }

    // The whole list is replaced: removed items are deleted, the order is the list's order
    private void ReplaceAchievements(IReadOnlyList<AchievementValues>? items)
    {
        items ??= [];
        if (items.Count > MaxAchievements)
            throw new DomainException($"A term can have at most {MaxAchievements} achievements.");
        _achievements.Clear();
        for (var i = 0; i < items.Count; i++)
            _achievements.Add(CouncilTermAchievement.Create(Id, i, items[i]));
    }

    private void ReplaceMembers(IReadOnlyList<MemberValues>? items)
    {
        items ??= [];
        if (items.Count > MaxMembers)
            throw new DomainException($"A term can have at most {MaxMembers} members.");
        _members.Clear();
        for (var i = 0; i < items.Count; i++)
            _members.Add(CouncilTermMember.Create(Id, i, items[i]));
    }

    // internal: shared with the achievement and member classes (same project)
    internal static string RequiredText(string? value, string label, int maxLength) =>
        OptionalText(value, label, maxLength)
            ?? throw new DomainException($"The {label} is required.");

    internal static string? OptionalText(string? value, string label, int maxLength)
    {
        var clean = value?.Trim();
        if (string.IsNullOrEmpty(clean))
            return null;
        if (clean.Length > maxLength)
            throw new DomainException($"The {label} cannot exceed {maxLength} characters.");
        return clean;
    }
}

public record CouncilTermValues(
    int? StartYear,
    int? EndYear,
    bool IsCommittee,
    string? PresidentAr,
    string? PresidentEn,
    string? NoteAr,
    string? NoteEn);