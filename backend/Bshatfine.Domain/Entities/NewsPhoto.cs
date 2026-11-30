using Bshatfine.Domain.Common;
using Bshatfine.Domain.Exceptions;

namespace Bshatfine.Domain.Entities;

// One photo of a news article. The photo with the lowest Position is the cover.
public class NewsPhoto
{
    public Guid Id { get; private set; }
    public Guid NewsId { get; private set; }
    public string StorageKey { get; private set; } = string.Empty;
    public int Position { get; private set; }
    public DateTime CreatedAt { get; private set; }

    // Required by EF Core
    private NewsPhoto() { }

    internal static NewsPhoto Create(Guid newsId, string storageKey, int position)
    {
        if (string.IsNullOrWhiteSpace(storageKey))
            throw new DomainException("Photo path is required.");

        return new NewsPhoto
        {
            Id = Guid.CreateVersion7(),
            NewsId = newsId,
            StorageKey = storageKey,
            Position = position,
            CreatedAt = Clock.UtcNow
        };
    }

    internal void ReplaceFile(string storageKey)
    {
        if (string.IsNullOrWhiteSpace(storageKey))
            throw new DomainException("Photo path is required.");
        StorageKey = storageKey;
    }

    internal void MoveTo(int position) => Position = position;
}