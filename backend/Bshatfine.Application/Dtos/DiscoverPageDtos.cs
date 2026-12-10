namespace Bshatfine.Application.Dtos;

// Public: one language. Null = not set (default text, or a dash for figures).
public record DiscoverPageDto(
    string? Title,
    string? Intro,
    string? StoryQuote,
    string? StoryText,
    int? AltitudeMeters,
    int? DistanceFromBeirutKm,
    int? Residents);

// Admin: both languages; Version is null until the first save
public record AdminDiscoverPageDto(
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
    int? Residents,
    DateTime? UpdatedAt,
    uint? Version);

// Saving replaces ALL fields: send every field, not only the changed ones
public record UpdateDiscoverPageRequest(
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
    int? Residents,
    uint? Version);