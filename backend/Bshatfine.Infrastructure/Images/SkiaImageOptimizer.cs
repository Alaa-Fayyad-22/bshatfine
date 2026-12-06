using Bshatfine.Application.Abstractions;
using SkiaSharp;

namespace Bshatfine.Infrastructure.Images;

public class SkiaImageOptimizer : IImageOptimizer
{
    private const long MaxPixels = 40_000_000; // ~40 megapixels; refuses "image bombs"
    private const int FullQuality = 100;       // original size and quality
    private const int SmallMaxSide = 960;      // cards are never shown bigger than this
    private const int SmallQuality = 85;

    public Task<OptimizedImage?> OptimizeAsync(Stream input, CancellationToken ct)
    {
        using var codec = SKCodec.Create(input);
        if (codec is null)
            return Task.FromResult<OptimizedImage?>(null); // not a decodable image

        // Check the size BEFORE decoding: a small file can claim huge dimensions
        if ((long)codec.Info.Width * codec.Info.Height > MaxPixels)
            return Task.FromResult<OptimizedImage?>(null);

        using var decoded = SKBitmap.Decode(codec);
        if (decoded is null)
            return Task.FromResult<OptimizedImage?>(null);

        using var oriented = ApplyOrientation(decoded, codec.EncodedOrigin);

        // Full version: original width and height, only the rotation fixed
        var full = Encode(oriented, FullQuality);

        // Small version for cards
        var (width, height) = FitInside(oriented.Width, oriented.Height, SmallMaxSide);
        using var resized = oriented.Resize(
            new SKImageInfo(width, height),
            new SKSamplingOptions(SKFilterMode.Linear, SKMipmapMode.Linear));
        var small = resized is null ? null : Encode(resized, SmallQuality);

        if (full is null || small is null)
            return Task.FromResult<OptimizedImage?>(null);

        return Task.FromResult<OptimizedImage?>(new OptimizedImage(full, small));
    }

    // Re-encoding drops all metadata (EXIF, GPS location, camera details)
    private static byte[]? Encode(SKBitmap bitmap, int quality)
    {
        using var image = SKImage.FromBitmap(bitmap);
        using var data = image.Encode(SKEncodedImageFormat.Webp, quality);
        return data?.ToArray();
    }

    // Phone photos are often stored sideways with a "rotate me" note (EXIF orientation)
    private static SKBitmap ApplyOrientation(SKBitmap source, SKEncodedOrigin origin)
    {
        var swapSides = origin is SKEncodedOrigin.RightTop or SKEncodedOrigin.LeftBottom;
        var result = new SKBitmap(
            swapSides ? source.Height : source.Width,
            swapSides ? source.Width : source.Height);

        using var canvas = new SKCanvas(result);
        switch (origin)
        {
            case SKEncodedOrigin.BottomRight: // upside down
                canvas.Translate(result.Width, result.Height);
                canvas.RotateDegrees(180);
                break;
            case SKEncodedOrigin.RightTop:    // rotate 90° clockwise
                canvas.Translate(result.Width, 0);
                canvas.RotateDegrees(90);
                break;
            case SKEncodedOrigin.LeftBottom:  // rotate 90° counter-clockwise
                canvas.Translate(0, result.Height);
                canvas.RotateDegrees(270);
                break;
        }

        canvas.DrawBitmap(source, 0, 0, new SKSamplingOptions(SKFilterMode.Linear));
        return result;
    }

    // Shrink to fit inside max×max, keeping proportions; never enlarge
    private static (int Width, int Height) FitInside(int width, int height, int max)
    {
        var scale = Math.Min(1.0, (double)max / Math.Max(width, height));
        return ((int)Math.Round(width * scale), (int)Math.Round(height * scale));
    }
}