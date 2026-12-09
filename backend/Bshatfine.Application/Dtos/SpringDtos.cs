namespace Bshatfine.Application.Dtos;

public record SpringPhotoDto(Guid Id, string Url);

// Public: one language, published only
public record SpringDto(
    Guid Id,
    string Category,
    string Name,
    string Description,
    List<SpringPhotoDto> Photos);

// Admin: everything
public record AdminSpringDto(
    Guid Id,
    string Category,
    string NameAr,
    string? NameEn,
    string DescriptionAr,
    string? DescriptionEn,
    int DisplayOrder,
    bool IsPublished,
    DateTime CreatedAt,
    DateTime? UpdatedAt,
    uint Version,
    List<SpringPhotoDto> Photos);

// Category: "spring", "heritage" or "other"; empty = spring
public record CreateSpringRequest(
    string? NameAr,
    string? NameEn,
    string? DescriptionAr,
    string? DescriptionEn,
    string? Category);

// Category empty = keep the current one
public record UpdateSpringRequest(
    string? NameAr,
    string? NameEn,
    string? DescriptionAr,
    string? DescriptionEn,
    string? Category,
    uint? Version);