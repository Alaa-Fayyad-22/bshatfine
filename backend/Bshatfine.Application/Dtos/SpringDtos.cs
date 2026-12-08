namespace Bshatfine.Application.Dtos;

public record SpringPhotoDto(Guid Id, string Url);

// Public: one language, published springs only
public record SpringDto(
    Guid Id,
    string Name,
    string Description,
    List<SpringPhotoDto> Photos);

// Admin: everything
public record AdminSpringDto(
    Guid Id,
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

public record CreateSpringRequest(
    string? NameAr,
    string? NameEn,
    string? DescriptionAr,
    string? DescriptionEn);

public record UpdateSpringRequest(
    string? NameAr,
    string? NameEn,
    string? DescriptionAr,
    string? DescriptionEn,
    uint? Version);