using Bshatfine.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Bshatfine.Infrastructure.Persistence.Configurations;

public class SpringConfiguration : IEntityTypeConfiguration<Spring>
{
    public void Configure(EntityTypeBuilder<Spring> builder)
    {
        builder.ToTable("Springs");
        builder.HasKey(s => s.Id);
        builder.Property(s => s.Id).ValueGeneratedNever(); // the domain creates the Id

        builder.Property(s => s.NameAr).IsRequired().HasMaxLength(Spring.NameMaxLength);
        builder.Property(s => s.NameEn).HasMaxLength(Spring.NameMaxLength);
        builder.Property(s => s.DescriptionAr).IsRequired().HasMaxLength(Spring.DescriptionMaxLength);
        builder.Property(s => s.DescriptionEn).HasMaxLength(Spring.DescriptionMaxLength);
        builder.Property(s => s.Category).IsRequired().HasMaxLength(Spring.CategoryMaxLength);

        builder.Property(s => s.Version).IsRowVersion(); // PostgreSQL xmin

        // The public page asks for "published springs, in order"
        builder.HasIndex(s => new { s.IsPublished, s.DisplayOrder });

        // A spring owns its photos: deleting the spring deletes its photo rows
        builder.HasMany(s => s.Photos)
            .WithOne()
            .HasForeignKey(p => p.SpringId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.Ignore(s => s.OrderedPhotos); // calculated, not a column
    }
}