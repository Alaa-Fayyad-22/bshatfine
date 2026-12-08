using Bshatfine.Application.Abstractions;
using Bshatfine.Application.Common;
using Bshatfine.Application.Dtos;
using Bshatfine.Application.Security;
using Bshatfine.Domain.Common;
using Bshatfine.Domain.Entities;
using Bshatfine.Domain.Enums;
using Bshatfine.Domain.Exceptions;

namespace Bshatfine.Application.Services;

public class DiscoverPageService(IDiscoverPageRepository repository, IAuditLogger audit)
{
    // Public: never 404. Before anything is saved, both texts are null (= default text).
    public async Task<DiscoverPageDto> GetPublicAsync(string lang, CancellationToken ct)
    {
        var language = EnumParsing.ParseName<Language>(lang, "language");
        var page = await repository.GetReadOnlyAsync(ct) ?? DiscoverPage.CreateEmpty();

        // Requested language only: an empty English title must not show the Arabic one
        return language == Language.Ar
            ? new DiscoverPageDto(page.TitleAr, page.IntroAr)
            : new DiscoverPageDto(page.TitleEn, page.IntroEn);
    }

    public async Task<AdminDiscoverPageDto> GetForAdminAsync(CancellationToken ct)
    {
        var existing = await repository.GetReadOnlyAsync(ct);
        return ToAdminDto(existing ?? DiscoverPage.CreateEmpty(), exists: existing is not null);
    }

    public async Task<AdminDiscoverPageDto> UpdateAsync(UpdateDiscoverPageRequest request, CancellationToken ct)
    {
        var page = await repository.GetAsync(ct);

        if (page is null)
        {
            // The very first save creates the row
            page = DiscoverPage.CreateEmpty();
            repository.Add(page);
        }
        else
        {
            if (request.Version is not { } version)
                throw new DomainException("The version is required. Reload the page and try again.");
            repository.SetExpectedVersion(page, version);
        }

        page.Update(new DiscoverPageValues(
            request.TitleAr, request.TitleEn,
            request.IntroAr, request.IntroEn));

        await repository.SaveChangesAsync(ct);
        await audit.LogAsync(new AuditEvent(AuditActions.DiscoverPageUpdated, "DiscoverPage", "discover"), ct);

        return ToAdminDto(page, exists: true);
    }

    private static AdminDiscoverPageDto ToAdminDto(DiscoverPage p, bool exists) =>
        new(p.TitleAr, p.TitleEn, p.IntroAr, p.IntroEn,
            p.UpdatedAt, exists ? p.Version : null);
}