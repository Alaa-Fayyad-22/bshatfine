using Bshatfine.Domain.Common;
using Bshatfine.Domain.Exceptions;

namespace Bshatfine.Domain.Entities;

// The Discover page's editable texts and figures. Exactly one row exists.
public class DiscoverPage
{
    public const int SingletonId = 1;
    public const int TitleMaxLength = 100;
    public const int IntroMaxLength = 1000;
    public const int QuoteMaxLength = 200;
    public const int StoryMaxLength = 2000;

    public int Id { get; private set; }

    // Header (empty = the site shows its default text)
    public string? TitleAr { get; private set; }
    public string? TitleEn { get; private set; }
    public string? IntroAr { get; private set; }
    public string? IntroEn { get; private set; }

    // The village story: opening line + text
    public string? StoryQuoteAr { get; private set; }
    public string? StoryQuoteEn { get; private set; }
    public string? StoryTextAr { get; private set; }
    public string? StoryTextEn { get; private set; }

    // At a glance (empty = shown as a dash)
    public int? AltitudeMeters { get; private set; }
    public int? DistanceFromBeirutKm { get; private set; }
    public int? Residents { get; private set; }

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
        StoryQuoteAr = OptionalText(values.StoryQuoteAr, "Arabic opening line", QuoteMaxLength);
        StoryQuoteEn = OptionalText(values.StoryQuoteEn, "English opening line", QuoteMaxLength);
        StoryTextAr = OptionalText(values.StoryTextAr, "Arabic story text", StoryMaxLength);
        StoryTextEn = OptionalText(values.StoryTextEn, "English story text", StoryMaxLength);
        AltitudeMeters = OptionalNumber(values.AltitudeMeters, "altitude", 0, 3000);
        DistanceFromBeirutKm = OptionalNumber(values.DistanceFromBeirutKm, "distance from Beirut", 0, 500);
        Residents = OptionalNumber(values.Residents, "number of residents", 0, 1_000_000);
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

    // Empty means "not set"; outside the sensible range is refused
    private static int? OptionalNumber(int? value, string label, int min, int max)
    {
        if (value is null)
            return null;
        if (value < min || value > max)
            throw new DomainException($"The {label} must be between {min} and {max}.");
        return value;
    }
}

public record DiscoverPageValues(
    string? TitleAr,
    string? TitleEn,
    string? IntroAr,
    string? IntroEn,
    string? StoryQuoteAr,
    string? StoryQuoteEn,
    string? StoryTextAr,
    string? StoryTextEn,
    int? AltitudeMeters,
    int? DistanceFromBeirutKm,
    int? Residents);