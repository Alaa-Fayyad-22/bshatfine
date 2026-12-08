using Bshatfine.Domain.Common;
using Bshatfine.Domain.Exceptions;

namespace Bshatfine.Domain.Entities;

public class DiscoverPage
{
    public const int SingletonId = 1;
    public const int TitleMaxLength = 100;
    public const int IntroMaxLength = 1000;

    public int Id { get; private set; }

    // Discover page header (empty = the site shows its default text)
    public string? TitleAr { get; private set; }
    public string? TitleEn { get; private set; }
    public string? IntroAr { get; private set; }
    public string? IntroEn { get; private set; }

    public DateTime? UpdatedAt { get; private set; }
    public uint Version { get; private set; } // concurrency (PostgreSQL xmin)

    private DiscoverPage() { } // for EF Core

    public static DiscoverPage CreateEmpty() => new() { Id = SingletonId };

    public void Update(DiscoverPageValues values)
    {
        TitleAr = OptionalText(values.TitleAr, "Arabic title", TitleMaxLength);
        TitleEn = OptionalText(values.TitleEn, "English title", TitleMaxLength);
        IntroAr = OptionalText(values.IntroAr, "Arabic introduction", IntroMaxLength);
        IntroEn = OptionalText(values.IntroEn, "English introduction", IntroMaxLength);
        UpdatedAt = Clock.UtcNow;
    }

    // Trims spaces; empty means "not set"; too long is refused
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

public record DiscoverPageValues(
    string? TitleAr,
    string? TitleEn,
    string? IntroAr,
    string? IntroEn);
