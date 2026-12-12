using Bshatfine.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Bshatfine.Infrastructure.Persistence.Configurations;

public class CouncilTermConfiguration : IEntityTypeConfiguration<CouncilTerm>
{
    public void Configure(EntityTypeBuilder<CouncilTerm> builder)
    {
        builder.ToTable("CouncilTerms");
        builder.HasKey(t => t.Id);
        builder.Property(t => t.Id).ValueGeneratedNever();

        builder.Property(t => t.PresidentAr).IsRequired().HasMaxLength(CouncilTerm.PresidentMaxLength);
        builder.Property(t => t.PresidentEn).HasMaxLength(CouncilTerm.PresidentMaxLength);
        builder.Property(t => t.NoteAr).HasMaxLength(CouncilTerm.NoteMaxLength);
        builder.Property(t => t.NoteEn).HasMaxLength(CouncilTerm.NoteMaxLength);

        builder.Property(t => t.Version).IsRowVersion(); // PostgreSQL xmin

        // The public timeline asks for "published terms, by start year"
        builder.HasIndex(t => new { t.IsPublished, t.StartYear });

        // At most ONE open council (no end year) at a time, guaranteed by the database itself.
        // Committees are not counted.
        builder.HasIndex(t => t.IsCommittee)
            .IsUnique()
            .HasFilter("\"EndYear\" IS NULL AND \"IsCommittee\" = false")
            .HasDatabaseName("IX_CouncilTerms_OneOpenCouncil");

        builder.HasMany(t => t.Achievements)
            .WithOne()
            .HasForeignKey(a => a.CouncilTermId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.HasMany(t => t.Members)
            .WithOne()
            .HasForeignKey(m => m.CouncilTermId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.Ignore(t => t.OrderedAchievements);
        builder.Ignore(t => t.OrderedMembers);
    }
}