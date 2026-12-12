using Bshatfine.Domain.Exceptions;

namespace Bshatfine.Domain.Entities;

// One achievement of a council term; Position 0 is the highlight shown in the list
public class CouncilTermAchievement
{
    public const int TextMaxLength = 300;

    public Guid Id { get; private set; }
    public Guid CouncilTermId { get; private set; }
    public int Position { get; private set; }
    public string TextAr { get; private set; } = string.Empty;
    public string? TextEn { get; private set; }

    private CouncilTermAchievement() { } // for EF Core

    internal static CouncilTermAchievement Create(Guid termId, int position, AchievementValues values) => new()
    {
        Id = Guid.CreateVersion7(),
        CouncilTermId = termId,
        Position = position,
        TextAr = CouncilTerm.RequiredText(values.TextAr, $"Arabic text of achievement {position + 1}", TextMaxLength),
        TextEn = CouncilTerm.OptionalText(values.TextEn, $"English text of achievement {position + 1}", TextMaxLength)
    };
}

public record AchievementValues(string? TextAr, string? TextEn);