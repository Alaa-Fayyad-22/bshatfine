using Bshatfine.Domain.Common;
using Bshatfine.Domain.Exceptions;

namespace Bshatfine.Domain.Entities;


// The allowed place categories (stored as these exact words)
public static class PlaceCategories
{
    public const string Spring = "spring";
    public const string Heritage = "heritage";
    public const string Other = "other";
    public static readonly string[] All = [Spring, Heritage, Other];
}


// One spring on the Discover page: its texts and photos. Shown in DisplayOrder.
public class Spring
{
    public const int NameMaxLength = 150;
    public const int DescriptionMaxLength = 2000;
    public const int MaxPhotos = 10;
    public const int CategoryMaxLength = 20;

    private readonly List<SpringPhoto> _photos = [];

    public Guid Id { get; private set; }
    public string Category { get; private set; } = PlaceCategories.Spring;
    public string NameAr { get; private set; } = string.Empty;
    public string? NameEn { get; private set; }
    public string DescriptionAr { get; private set; } = string.Empty;
    public string? DescriptionEn { get; private set; }
    public int DisplayOrder { get; private set; }
    public bool IsPublished { get; private set; }
    public DateTime CreatedAt { get; private set; }
    public DateTime? UpdatedAt { get; private set; }
    public uint Version { get; private set; } // concurrency (PostgreSQL xmin)

    public IReadOnlyCollection<SpringPhoto> Photos => _photos;
    public IReadOnlyList<SpringPhoto> OrderedPhotos => _photos.OrderBy(p => p.Position).ToList();

    private Spring() { } // for EF Core

    public static Spring Create(SpringValues values, int displayOrder)
    {
        var spring = new Spring
        {
            Id = Guid.CreateVersion7(),
            DisplayOrder = displayOrder,
            CreatedAt = Clock.UtcNow
        };
        spring.Apply(values);
        return spring;
    }

    public void Update(SpringValues values)
    {
        Apply(values);
        Touch();
    }

    public void Publish()
    {
        if (IsPublished) return;
        IsPublished = true;
        Touch();
    }

    public void Unpublish()
    {
        if (!IsPublished) return;
        IsPublished = false;
        Touch();
    }

    // Used when two springs swap places (move up / move down)
    public void SetDisplayOrder(int displayOrder)
    {
        DisplayOrder = displayOrder;
        Touch();
    }

    // ---------- Photos ----------

    public SpringPhoto AddPhoto(string storageKey)
    {
        if (string.IsNullOrWhiteSpace(storageKey) || storageKey.Length > SpringPhoto.StorageKeyMaxLength)
            throw new DomainException("The photo could not be saved.");
        if (_photos.Count >= MaxPhotos)
            throw new DomainException($"A spring can have at most {MaxPhotos} photos.");

        var photo = SpringPhoto.Create(Id, storageKey, _photos.Count);
        _photos.Add(photo);
        Touch();
        return photo;
    }

    // Returns the removed photo's storage key (so the file can be deleted), or null if not found
    public string? RemovePhoto(Guid photoId)
    {
        var photo = _photos.FirstOrDefault(p => p.Id == photoId);
        if (photo is null)
            return null;

        _photos.Remove(photo);
        Renumber(OrderedPhotos);
        Touch();
        return photo.StorageKey;
    }

    // direction: -1 = up, +1 = down. Returns false if the photo doesn't exist.
    public bool MovePhoto(Guid photoId, int direction)
    {
        if (direction is not (-1 or 1))
            throw new DomainException("The direction must be up or down.");

        var ordered = OrderedPhotos.ToList();
        var index = ordered.FindIndex(p => p.Id == photoId);
        if (index < 0)
            return false;

        var target = index + direction;
        if (target < 0 || target >= ordered.Count)
            return true; // already first or last: nothing to do

        (ordered[index], ordered[target]) = (ordered[target], ordered[index]);
        Renumber(ordered);
        Touch();
        return true;
    }

    // ---------- Helpers ----------

    private void Apply(SpringValues values)
    {
        Category = ParseCategory(values.Category) ?? Category; // empty = keep the current one
        NameAr = RequiredText(values.NameAr, "Arabic name", NameMaxLength);
        NameEn = OptionalText(values.NameEn, "English name", NameMaxLength);
        DescriptionAr = RequiredText(values.DescriptionAr, "Arabic description", DescriptionMaxLength);
        DescriptionEn = OptionalText(values.DescriptionEn, "English description", DescriptionMaxLength);
    }

    // Positions always 0, 1, 2… with no gaps
    private static void Renumber(IReadOnlyList<SpringPhoto> ordered)
    {
        for (var i = 0; i < ordered.Count; i++)
            ordered[i].MoveTo(i);
    }

    private void Touch() => UpdatedAt = Clock.UtcNow;

    private static string? ParseCategory(string? value)
    {
        var clean = value?.Trim().ToLowerInvariant();
        if (string.IsNullOrEmpty(clean))
            return null;
        if (!PlaceCategories.All.Contains(clean))
            throw new DomainException("The category must be spring, heritage or other.");
        return clean;
    }

    private static string RequiredText(string? value, string label, int maxLength) =>
        OptionalText(value, label, maxLength)
            ?? throw new DomainException($"The {label} is required.");

    private static string? OptionalText(string? value, string label, int maxLength)
    {
        var clean = value?.Trim();
        if (string.IsNullOrEmpty(clean))
            return null;
        if (clean.Length > maxLength)
            throw new DomainException($"The {label} cannot exceed {maxLength} characters.");
        return clean;
    }
}

public record SpringValues(
    string? NameAr,
    string? NameEn,
    string? DescriptionAr,
    string? DescriptionEn,
    string? Category);