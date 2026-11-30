using Bshatfine.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Bshatfine.Infrastructure.Persistence.Configurations;

public class NewsPhotoConfiguration : IEntityTypeConfiguration<NewsPhoto>
{
    public void Configure(EntityTypeBuilder<NewsPhoto> builder)
    {
        builder.ToTable("NewsPhotos");
        builder.HasKey(p => p.Id);
        builder.Property(p => p.Id).ValueGeneratedNever();
        builder.Property(p => p.StorageKey).HasMaxLength(300).IsRequired();

        // Not unique: swapping two photos briefly gives both the same position inside one save
        builder.HasIndex(p => new { p.NewsId, p.Position });
    }
}