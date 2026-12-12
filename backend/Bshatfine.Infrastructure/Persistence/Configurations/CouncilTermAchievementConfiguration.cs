using Bshatfine.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Bshatfine.Infrastructure.Persistence.Configurations;

public class CouncilTermAchievementConfiguration : IEntityTypeConfiguration<CouncilTermAchievement>
{
    public void Configure(EntityTypeBuilder<CouncilTermAchievement> builder)
    {
        builder.ToTable("CouncilTermAchievements");
        builder.HasKey(a => a.Id);
        builder.Property(a => a.Id).ValueGeneratedNever();

        builder.Property(a => a.TextAr).IsRequired().HasMaxLength(CouncilTermAchievement.TextMaxLength);
        builder.Property(a => a.TextEn).HasMaxLength(CouncilTermAchievement.TextMaxLength);

        builder.HasIndex(a => new { a.CouncilTermId, a.Position });
    }
}