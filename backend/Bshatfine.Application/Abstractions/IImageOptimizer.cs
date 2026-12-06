namespace Bshatfine.Application.Abstractions;

// Full = original size at full quality (gallery, big views).
// Small = a light version for cards and lists.
public record OptimizedImage(byte[] Full, byte[] Small);

public interface IImageOptimizer
{
    // Returns both WebP versions, or null if the input can't be decoded as an image.
    Task<OptimizedImage?> OptimizeAsync(Stream input, CancellationToken ct);
}