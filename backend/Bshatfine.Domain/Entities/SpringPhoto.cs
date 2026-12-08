using Bshatfine.Domain.Common;

namespace Bshatfine.Domain.Entities;

// One photo of a spring; Position 0 is shown first
public class SpringPhoto
{
    public const int StorageKeyMaxLength = 300;

    public Guid Id { get; private set; }
    public Guid SpringId { get; private set; }
    public string StorageKey { get; private set; } = string.Empty;
    public int Position { get; private set; }
    public DateTime CreatedAt { get; private set; }

    private SpringPhoto() { } // for EF Core

    // internal: only Spring (same project) can create or move its photos
    internal static SpringPhoto Create(Guid springId, string storageKey, int position) => new()
    {
        Id = Guid.CreateVersion7(),
        SpringId = springId,
        StorageKey = storageKey,
        Position = position,
        CreatedAt = Clock.UtcNow
    };

    internal void MoveTo(int position) => Position = position;
}