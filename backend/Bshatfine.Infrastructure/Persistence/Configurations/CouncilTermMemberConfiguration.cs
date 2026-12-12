using Bshatfine.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Bshatfine.Infrastructure.Persistence.Configurations;

public class CouncilTermMemberConfiguration : IEntityTypeConfiguration<CouncilTermMember>
{
    public void Configure(EntityTypeBuilder<CouncilTermMember> builder)
    {
        builder.ToTable("CouncilTermMembers");
        builder.HasKey(m => m.Id);
        builder.Property(m => m.Id).ValueGeneratedNever();

        builder.Property(m => m.NameAr).IsRequired().HasMaxLength(CouncilTermMember.NameMaxLength);
        builder.Property(m => m.NameEn).HasMaxLength(CouncilTermMember.NameMaxLength);
        builder.Property(m => m.RoleAr).HasMaxLength(CouncilTermMember.RoleMaxLength);
        builder.Property(m => m.RoleEn).HasMaxLength(CouncilTermMember.RoleMaxLength);

        builder.HasIndex(m => new { m.CouncilTermId, m.Position });
    }
}