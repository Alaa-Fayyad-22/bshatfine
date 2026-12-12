using Bshatfine.Domain.Entities;

namespace Bshatfine.Application.Abstractions;

public interface ICouncilTermRepository
{
    Task<List<CouncilTerm>> GetPublishedAsync(CancellationToken ct);      // public timeline, read-only
    Task<List<CouncilTerm>> GetAllAsync(CancellationToken ct);            // admin list, read-only
    Task<CouncilTerm?> GetByIdAsync(Guid id, CancellationToken ct);       // tracked, for changes
    Task<CouncilTerm?> GetOpenCouncilAsync(CancellationToken ct);         // tracked: the council with no end year
    void Add(CouncilTerm term);
    void Remove(CouncilTerm term);
    void SetExpectedVersion(CouncilTerm term, uint version);
    Task RunInTransactionAsync(Func<Task> work, CancellationToken ct);    // all-or-nothing for several saves
    Task SaveChangesAsync(CancellationToken ct);
}