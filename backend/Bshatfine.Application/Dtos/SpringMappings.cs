using Bshatfine.Application.Abstractions;
using Bshatfine.Domain.Entities;
using Bshatfine.Domain.Enums;

namespace Bshatfine.Application.Dtos;

public static class SpringMappings
{
    // English page: English text if filled in, otherwise the Arabic one
    public static SpringDto ToDto(this Spring spring, Language language, IFileStorage storage) =>
    new(spring.Id,
        spring.Category,
        language == Language.En ? spring.NameEn ?? spring.NameAr : spring.NameAr,
        language == Language.En ? spring.DescriptionEn ?? spring.DescriptionAr : spring.DescriptionAr,
        spring.ToPhotoDtos(storage));

    public static AdminSpringDto ToAdminDto(this Spring spring, IFileStorage storage) =>
        new(spring.Id,
            spring.Category,
            spring.NameAr, spring.NameEn,
            spring.DescriptionAr, spring.DescriptionEn,
            spring.DisplayOrder, spring.IsPublished,
            spring.CreatedAt, spring.UpdatedAt, spring.Version,
            spring.ToPhotoDtos(storage));

    private static List<SpringPhotoDto> ToPhotoDtos(this Spring spring, IFileStorage storage) =>
        spring.OrderedPhotos
            .Select(p => new SpringPhotoDto(p.Id, storage.GetPublicUrl(p.StorageKey)))
            .ToList();
}