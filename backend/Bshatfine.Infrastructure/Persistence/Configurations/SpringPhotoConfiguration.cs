using Bshatfine.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Bshatfine.Infrastructure.Persistence.Configurations;

public class SpringPhotoConfiguration : IEntityTypeConfiguration<SpringPhoto>
{
    public void Configure(EntityTypeBuilder<SpringPhoto> builder)
    {
        builder.ToTable("SpringPhotos");
        builder.HasKey(p => p.Id);
        builder.Property(p => p.Id).ValueGeneratedNever();

        builder.Property(p => p.StorageKey).IsRequired().HasMaxLength(SpringPhoto.StorageKeyMaxLength);

        // Loading a spring's photos in order
        builder.HasIndex(p => new { p.SpringId, p.Position });
    }
}