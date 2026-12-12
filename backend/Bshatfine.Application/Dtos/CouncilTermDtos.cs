namespace Bshatfine.Application.Dtos;

// ---------- Public: one language ----------
public record CouncilTermMemberDto(string Name, string? Role);

public record CouncilTermDto(
    Guid Id,
    int StartYear,
    int? EndYear,                // null = "today"
    bool IsCommittee,
    string President,
    string? Note,
    List<string> Achievements,   // the first one is the highlight
    List<CouncilTermMemberDto> Members);

// ---------- Admin: both languages ----------
public record AchievementDto(string TextAr, string? TextEn);
public record MemberDto(string NameAr, string? NameEn, string? RoleAr, string? RoleEn);

public record AdminCouncilTermDto(
    Guid Id,
    int StartYear,
    int? EndYear,
    bool IsCommittee,
    string PresidentAr,
    string? PresidentEn,
    string? NoteAr,
    string? NoteEn,
    bool IsPublished,
    DateTime CreatedAt,
    DateTime? UpdatedAt,
    uint Version,
    List<AchievementDto> Achievements,
    List<MemberDto> Members);

// ---------- Requests ----------
public record AchievementInput(string? TextAr, string? TextEn);
public record MemberInput(string? NameAr, string? NameEn, string? RoleAr, string? RoleEn);

// Saving sends the WHOLE lists: what's missing is removed, the order is the list's order
public record CreateCouncilTermRequest(
    int? StartYear, int? EndYear, bool IsCommittee,
    string? PresidentAr, string? PresidentEn,
    string? NoteAr, string? NoteEn,
    List<AchievementInput>? Achievements,
    List<MemberInput>? Members);

public record UpdateCouncilTermRequest(
    int? StartYear, int? EndYear, bool IsCommittee,
    string? PresidentAr, string? PresidentEn,
    string? NoteAr, string? NoteEn,
    List<AchievementInput>? Achievements,
    List<MemberInput>? Members,
    uint? Version);

// Election day: the new council's start year and president
public record StartNewTermRequest(int? StartYear, string? PresidentAr, string? PresidentEn);