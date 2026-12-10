using Bshatfine.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Bshatfine.Infrastructure.Persistence.Configurations;

public class DiscoverPageConfiguration : IEntityTypeConfiguration<DiscoverPage>
{
	public void Configure(EntityTypeBuilder<DiscoverPage> builder)
	{
		builder.ToTable("DiscoverPage");
		builder.HasKey(p => p.Id);
		builder.Property(p => p.Id).ValueGeneratedNever(); // always 1, never auto-numbered

		builder.Property(p => p.TitleAr).HasMaxLength(DiscoverPage.TitleMaxLength);
		builder.Property(p => p.TitleEn).HasMaxLength(DiscoverPage.TitleMaxLength);
		builder.Property(p => p.IntroAr).HasMaxLength(DiscoverPage.IntroMaxLength);
		builder.Property(p => p.IntroEn).HasMaxLength(DiscoverPage.IntroMaxLength);
        builder.Property(p => p.StoryQuoteAr).HasMaxLength(DiscoverPage.QuoteMaxLength);
        builder.Property(p => p.StoryQuoteEn).HasMaxLength(DiscoverPage.QuoteMaxLength);
        builder.Property(p => p.StoryTextAr).HasMaxLength(DiscoverPage.StoryMaxLength);
        builder.Property(p => p.StoryTextEn).HasMaxLength(DiscoverPage.StoryMaxLength);

        builder.Property(p => p.Version).IsRowVersion(); // PostgreSQL xmin
	}
}