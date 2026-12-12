namespace Bshatfine.Domain.Entities;

// One member of a council term, in display order
public class CouncilTermMember
{
    public const int NameMaxLength = 150;
    public const int RoleMaxLength = 100;

    public Guid Id { get; private set; }
    public Guid CouncilTermId { get; private set; }
    public int Position { get; private set; }
    public string NameAr { get; private set; } = string.Empty;
    public string? NameEn { get; private set; }
    public string? RoleAr { get; private set; }
    public string? RoleEn { get; private set; }

    private CouncilTermMember() { } // for EF Core

    internal static CouncilTermMember Create(Guid termId, int position, MemberValues values) => new()
    {
        Id = Guid.CreateVersion7(),
        CouncilTermId = termId,
        Position = position,
        NameAr = CouncilTerm.RequiredText(values.NameAr, $"Arabic name of member {position + 1}", NameMaxLength),
        NameEn = CouncilTerm.OptionalText(values.NameEn, $"English name of member {position + 1}", NameMaxLength),
        RoleAr = CouncilTerm.OptionalText(values.RoleAr, $"Arabic role of member {position + 1}", RoleMaxLength),
        RoleEn = CouncilTerm.OptionalText(values.RoleEn, $"English role of member {position + 1}", RoleMaxLength)
    };
}

public record MemberValues(string? NameAr, string? NameEn, string? RoleAr, string? RoleEn);