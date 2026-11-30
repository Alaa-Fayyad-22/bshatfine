using Bshatfine.Domain.Enums;
using Bshatfine.Domain.Exceptions;
using Bshatfine.Domain.Common;
namespace Bshatfine.Domain.Entities;

public class News
{
    public const int MaxPhotos = 50;

    public Guid Id { get; private set; }
    public NewsStatus Status { get; private set; }
    public DateTime CreatedAt { get; private set; }
    public DateTime? UpdatedAt { get; private set; }
    public DateTime? PublishedAt { get; private set; }
    public string Slug { get; private set; } = string.Empty;
    public uint Version { get; private set; }

    // Always the storage key of the first photo (or null when there are no photos).
    // Kept as a column so the news lists can read the cover without loading the photos.
    public string? CoverImagePath { get; private set; }

    private readonly List<NewsTranslations> _translations = [];
    public IReadOnlyCollection<NewsTranslations> Translations => _translations;

    private readonly List<NewsPhoto> _photos = [];
    public IReadOnlyCollection<NewsPhoto> Photos => _photos;

    // Photos in display order: the first one is the cover
    public IReadOnlyList<NewsPhoto> OrderedPhotos => _photos.OrderBy(p => p.Position).ToList();

    // Required by EF Core to create objects when reading from the database
    private News() { }

    public NewsTranslations? GetTranslation(Language language) =>
    _translations.FirstOrDefault(t => t.Language == language);

    public void SetTranslation(Language language, string title, string body)
    {
        if (Status == NewsStatus.Archived)
            throw new DomainException("Archived news cannot be edited.");
        var existing = GetTranslation(language);

        if (existing is not null)
        {
            existing.Update(title, body);
        }
        else
        {
            _translations.Add(NewsTranslations.Create(Id, language, title, body));
        }

        UpdatedAt = Clock.UtcNow;

        RefreshSlug();
    }

    // ---------- Photos ----------

    public NewsPhoto AddPhoto(string storageKey)
    {
        EnsurePhotosEditable();

        if (_photos.Count >= MaxPhotos)
            throw new DomainException($"An article can have at most {MaxPhotos} photos.");

        var position = _photos.Count == 0 ? 0 : _photos.Max(p => p.Position) + 1;
        var photo = NewsPhoto.Create(Id, storageKey, position);
        _photos.Add(photo);

        PhotosChanged();
        return photo;
    }

    // Returns the storage key of the removed photo (so the file can be deleted),
    // or null when the photo does not belong to this article.
    public string? RemovePhoto(Guid photoId)
    {
        EnsurePhotosEditable();

        var photo = _photos.FirstOrDefault(p => p.Id == photoId);
        if (photo is null)
            return null;

        _photos.Remove(photo);
        Renumber();
        PhotosChanged();
        return photo.StorageKey;
    }

    // direction: -1 = one place earlier (up), +1 = one place later (down).
    // Returns false when the photo does not belong to this article.
    // Moving the first photo up or the last photo down changes nothing.
    public bool MovePhoto(Guid photoId, int direction)
    {
        EnsurePhotosEditable();

        if (direction is not (-1 or 1))
            throw new DomainException("Direction must be up or down.");

        var ordered = OrderedPhotos;
        var index = ordered.ToList().FindIndex(p => p.Id == photoId);
        if (index < 0)
            return false;

        var target = index + direction;
        if (target < 0 || target >= ordered.Count)
            return true;

        var a = ordered[index];
        var b = ordered[target];
        var aPosition = a.Position;
        a.MoveTo(b.Position);
        b.MoveTo(aPosition);

        PhotosChanged();
        return true;
    }

    // Old "cover" API, kept for compatibility: replaces the first photo (or adds one).
    // The caller reads CoverImagePath BEFORE calling this to know which file to delete.
    public void SetCoverImage(string path)
    {
        EnsurePhotosEditable();

        if (string.IsNullOrWhiteSpace(path))
            throw new DomainException("Cover image path is required.");

        var first = OrderedPhotos.FirstOrDefault();
        if (first is null)
        {
            AddPhoto(path);
            return;
        }

        first.ReplaceFile(path);
        PhotosChanged();
    }

    // Old "cover" API, kept for compatibility: removes the first photo.
    public void RemoveCoverImage()
    {
        EnsurePhotosEditable();

        var first = OrderedPhotos.FirstOrDefault();
        if (first is null)
            return;

        RemovePhoto(first.Id);
    }

    private void EnsurePhotosEditable()
    {
        if (Status == NewsStatus.Archived)
            throw new DomainException("Archived news cannot be edited.");
    }

    // Keep positions 0, 1, 2, ... without gaps after a removal
    private void Renumber()
    {
        var i = 0;
        foreach (var p in OrderedPhotos)
            p.MoveTo(i++);
    }

    private void PhotosChanged()
    {
        CoverImagePath = OrderedPhotos.FirstOrDefault()?.StorageKey;
        UpdatedAt = Clock.UtcNow; // also changes the row version, so stale edits get a 409
    }

    // ---------- Slug, translations, status ----------

    private void RefreshSlug()
    {
        if (Status != NewsStatus.Draft)
            return;

        Slug = SlugGenerator.Generate(GetTranslation(Language.En)?.Title, Id);
    }

    public void RemoveTranslation(Language language)
    {
        if (Status == NewsStatus.Archived)
            throw new DomainException("Archived news cannot be edited.");

        if (language == Language.Ar)
            throw new DomainException("The Arabic translation cannot be removed.");

        var existing = GetTranslation(language);
        if (existing is null)
            return;

        _translations.Remove(existing);
        UpdatedAt = Clock.UtcNow;
        RefreshSlug();
    }

    public static News CreateDraft(IReadOnlyList<(Language Language, string Title, string Body)> translations)
    {
        if (translations.Count == 0)
            throw new DomainException("At least one translation is required.");

        if (translations.Select(t => t.Language).Distinct().Count() != translations.Count)
            throw new DomainException("Each language can only appear once.");

        var news = new News
        {
            Id = Guid.CreateVersion7(),
            Status = NewsStatus.Draft,
            CreatedAt = Clock.UtcNow
        };

        foreach (var t in translations)
            news._translations.Add(NewsTranslations.Create(news.Id, t.Language, t.Title, t.Body));

        news.RefreshSlug();

        return news;
    }


    public void Publish()
    {
        if (Status == NewsStatus.Published)
            throw new DomainException("News is already published.");

        if (Status == NewsStatus.Archived)
            throw new DomainException("Archived news cannot be published.");

        if (GetTranslation(Language.Ar) is null)
            throw new DomainException("An Arabic translation is required before publishing.");

        Status = NewsStatus.Published;
        var now = Clock.UtcNow;
        PublishedAt = now;
        UpdatedAt = now;
    }

    public void Archive()
    {
        if (Status == NewsStatus.Archived)
            throw new DomainException("News is already archived.");

        Status = NewsStatus.Archived;
        UpdatedAt = Clock.UtcNow;
    }

    public void Republish()
    {
        if (Status != NewsStatus.Archived)
            throw new DomainException("Only archived news can be republished.");

        if (GetTranslation(Language.Ar) is null)
            throw new DomainException("An Arabic translation is required before publishing.");

        Status = NewsStatus.Published;
        UpdatedAt = Clock.UtcNow;

    }

    // Drafts and archived news can be deleted. Published news must be archived first,
    // so a live article can't disappear with one click.
    public void EnsureCanBeDeleted()
    {
        if (Status == NewsStatus.Published)
            throw new DomainException("Published news cannot be deleted. Archive it first, then delete it.");
    }
}