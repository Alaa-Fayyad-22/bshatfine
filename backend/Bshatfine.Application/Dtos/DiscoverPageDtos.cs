namespace Bshatfine.Application.Dtos;

// Public: one language. Null = not set, the website shows its default text.
public record DiscoverPageDto(
    string? Title,
    string? Intro);

// Admin: both languages; Version is null until the first save
public record AdminDiscoverPageDto(
    string? TitleAr,
    string? TitleEn,
    string? IntroAr,
    string? IntroEn,
    DateTime? UpdatedAt,
    uint? Version);

public record UpdateDiscoverPageRequest(
    string? TitleAr,
    string? TitleEn,
    string? IntroAr,
    string? IntroEn,
    uint? Version);