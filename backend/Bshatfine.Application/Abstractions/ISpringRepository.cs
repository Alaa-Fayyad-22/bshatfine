using Bshatfine.Domain.Entities;

namespace Bshatfine.Application.Abstractions;

public interface ISpringRepository
{
    Task<List<Spring>> GetAllAsync(CancellationToken ct);            // admin: every spring, read-only
    Task<List<Spring>> GetPublishedAsync(CancellationToken ct);      // public: published only, read-only
    Task<Spring?> GetPublishedByIdAsync(Guid id, CancellationToken ct); // public: one published place, read-only
    Task<Spring?> GetByIdAsync(Guid id, CancellationToken ct);       // tracked, for changes
    Task<int> GetNextDisplayOrderAsync(CancellationToken ct);        // a new spring goes last
    Task<Spring?> GetNeighbourAsync(Spring spring, int direction, CancellationToken ct); // -1 above, +1 below
    void Add(Spring spring);
    void Remove(Spring spring);
    void SetExpectedVersion(Spring spring, uint version);
    Task SaveChangesAsync(CancellationToken ct);
}