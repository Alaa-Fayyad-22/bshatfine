using Bshatfine.Application.Abstractions;
using Bshatfine.Application.Common;
using Bshatfine.Application.Dtos;
using Bshatfine.Application.Images;
using Bshatfine.Application.Security;
using Bshatfine.Domain.Common;
using Bshatfine.Domain.Entities;
using Bshatfine.Domain.Enums;
using Bshatfine.Domain.Exceptions;

namespace Bshatfine.Application.Services;

public class SpringService(
    ISpringRepository repository,
    IFileStorage storage,
    CoverImageService images,
    IExclusiveLock exclusive,
    IAuditLogger audit)
{
    private const string PhotoFolder = "springs";
    private const string OrderLock = "springs-order";

    // ---------- Reading ----------

    public async Task<List<SpringDto>> GetPublishedAsync(string lang, CancellationToken ct)
    {
        var language = EnumParsing.ParseName<Language>(lang, "language");
        var springs = await repository.GetPublishedAsync(ct);
        return springs.Select(s => s.ToDto(language, storage)).ToList();
    }

    // Public: one published place, or null (= 404) if it doesn't exist or isn't published
    public async Task<SpringDto?> GetPublishedByIdAsync(Guid id, string lang, CancellationToken ct)
    {
        var language = EnumParsing.ParseName<Language>(lang, "language");
        var spring = await repository.GetPublishedByIdAsync(id, ct);
        return spring?.ToDto(language, storage);
    }

    public async Task<List<AdminSpringDto>> GetAllForAdminAsync(CancellationToken ct)
    {
        var springs = await repository.GetAllAsync(ct);
        return springs.Select(s => s.ToAdminDto(storage)).ToList();
    }

    public async Task<AdminSpringDto?> GetForAdminAsync(Guid id, CancellationToken ct)
    {
        var spring = await repository.GetByIdAsync(id, ct);
        return spring?.ToAdminDto(storage);
    }

    // ---------- Texts ----------

    // New springs start hidden and go to the end of the list
    public async Task<AdminSpringDto> CreateAsync(CreateSpringRequest request, CancellationToken ct)
    {
        var spring = await exclusive.RunAsync(OrderLock, async () =>
        {
            var order = await repository.GetNextDisplayOrderAsync(ct);
            var created = Spring.Create(ToValues(request.NameAr, request.NameEn, request.DescriptionAr, request.DescriptionEn, request.Category), order);
            repository.Add(created);
            await repository.SaveChangesAsync(ct);
            return created;
        }, ct);

        await audit.LogAsync(new AuditEvent(AuditActions.SpringCreated, "Spring", spring.Id.ToString()), ct);
        return spring.ToAdminDto(storage);
    }

    public async Task<AdminSpringDto?> UpdateAsync(Guid id, UpdateSpringRequest request, CancellationToken ct)
    {
        if (request.Version is not { } version)
            throw new DomainException("The version is required. Reload the page and try again.");

        var spring = await repository.GetByIdAsync(id, ct);
        if (spring is null)
            return null;

        repository.SetExpectedVersion(spring, version);
        spring.Update(ToValues(request.NameAr, request.NameEn, request.DescriptionAr, request.DescriptionEn, request.Category));
        await repository.SaveChangesAsync(ct);

        await audit.LogAsync(new AuditEvent(AuditActions.SpringUpdated, "Spring", id.ToString()), ct);
        return spring.ToAdminDto(storage);
    }

    public async Task<AdminSpringDto?> PublishAsync(Guid id, bool publish, CancellationToken ct)
    {
        var spring = await repository.GetByIdAsync(id, ct);
        if (spring is null)
            return null;

        if (publish) spring.Publish(); else spring.Unpublish();
        await repository.SaveChangesAsync(ct);

        var action = publish ? AuditActions.SpringPublished : AuditActions.SpringUnpublished;
        await audit.LogAsync(new AuditEvent(action, "Spring", id.ToString()), ct);
        return spring.ToAdminDto(storage);
    }

    // Swaps places with the spring directly above ("up") or below ("down")
    public async Task<AdminSpringDto?> MoveAsync(Guid id, string? direction, CancellationToken ct)
    {
        var step = ParseDirection(direction);

        var spring = await exclusive.RunAsync(OrderLock, async () =>
        {
            var current = await repository.GetByIdAsync(id, ct);
            if (current is null)
                return null;

            var neighbour = await repository.GetNeighbourAsync(current, step, ct);
            if (neighbour is null)
                return current; // already first or last

            var mine = current.DisplayOrder;
            var theirs = neighbour.DisplayOrder;
            if (mine == theirs)
            {
                current.SetDisplayOrder(mine + step); // same number: just step past it
            }
            else
            {
                current.SetDisplayOrder(theirs);
                neighbour.SetDisplayOrder(mine);
            }

            await repository.SaveChangesAsync(ct);
            return current;
        }, ct);

        if (spring is null)
            return null;

        await audit.LogAsync(new AuditEvent(AuditActions.SpringMoved, "Spring", id.ToString()), ct);
        return spring.ToAdminDto(storage);
    }

    // Deletes the spring, its photo rows (cascade) and then its photo files
    public async Task<bool> DeleteAsync(Guid id, CancellationToken ct)
    {
        var spring = await repository.GetByIdAsync(id, ct);
        if (spring is null)
            return false;

        var keys = spring.Photos.Select(p => p.StorageKey).ToList();
        repository.Remove(spring);
        await repository.SaveChangesAsync(ct);

        foreach (var key in keys)
            await storage.DeleteAsync(key, ct);

        await audit.LogAsync(new AuditEvent(AuditActions.SpringDeleted, "Spring", id.ToString()), ct);
        return true;
    }

    // ---------- Photos ----------

    public async Task<AdminSpringDto?> AddPhotoAsync(Guid id, Stream content, long length, CancellationToken ct)
    {
        // Converting is slow, so it happens BEFORE taking the lock
        var key = await images.SaveAsync(content, length, PhotoFolder, ct);

        try
        {
            var spring = await exclusive.RunAsync($"spring-photos:{id}", async () =>
            {
                var current = await repository.GetByIdAsync(id, ct);
                if (current is null)
                    return null;

                current.AddPhoto(key);
                await repository.SaveChangesAsync(ct);
                return current;
            }, ct);

            if (spring is null)
            {
                await storage.DeleteAsync(key, ct); // spring not found: don't leave an orphan file
                return null;
            }

            await audit.LogAsync(new AuditEvent(AuditActions.SpringPhotoAdded, "Spring", id.ToString()), ct);
            return spring.ToAdminDto(storage);
        }
        catch
        {
            // Too many photos, a conflict, anything: remove the file we just stored
            await storage.DeleteAsync(key, CancellationToken.None);
            throw;
        }
    }

    public async Task<AdminSpringDto?> RemovePhotoAsync(Guid id, Guid photoId, CancellationToken ct)
    {
        string? removedKey = null;

        var spring = await exclusive.RunAsync($"spring-photos:{id}", async () =>
        {
            var current = await repository.GetByIdAsync(id, ct);
            if (current is null)
                return null;

            removedKey = current.RemovePhoto(photoId);
            if (removedKey is null)
                return null; // photo not found

            await repository.SaveChangesAsync(ct);
            return current;
        }, ct);

        if (spring is null || removedKey is null)
            return null;

        await storage.DeleteAsync(removedKey, ct); // the row is gone; now the file
        await audit.LogAsync(new AuditEvent(AuditActions.SpringPhotoRemoved, "Spring", id.ToString()), ct);
        return spring.ToAdminDto(storage);
    }

    public async Task<AdminSpringDto?> MovePhotoAsync(Guid id, Guid photoId, string? direction, CancellationToken ct)
    {
        var step = ParseDirection(direction);

        var spring = await exclusive.RunAsync($"spring-photos:{id}", async () =>
        {
            var current = await repository.GetByIdAsync(id, ct);
            if (current is null || !current.MovePhoto(photoId, step))
                return null;

            await repository.SaveChangesAsync(ct);
            return current;
        }, ct);

        if (spring is null)
            return null;

        await audit.LogAsync(new AuditEvent(AuditActions.SpringPhotoMoved, "Spring", id.ToString()), ct);
        return spring.ToAdminDto(storage);
    }

    // ---------- Helpers ----------

    private static int ParseDirection(string? direction) => direction?.ToLowerInvariant() switch
    {
        "up" => -1,
        "down" => 1,
        _ => throw new DomainException("The direction must be \"up\" or \"down\".")
    };

    private static SpringValues ToValues(string? nameAr, string? nameEn, string? descriptionAr, string? descriptionEn, string? category) =>
    new(nameAr, nameEn, descriptionAr, descriptionEn, category);
}

