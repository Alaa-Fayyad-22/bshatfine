using Bshatfine.Domain.Entities;

namespace Bshatfine.Application.Abstractions;

public interface IDiscoverPageRepository
{
    Task<DiscoverPage?> GetAsync(CancellationToken ct);          // tracked, for changes
    Task<DiscoverPage?> GetReadOnlyAsync(CancellationToken ct);  // for reading
    void Add(DiscoverPage page);
    void SetExpectedVersion(DiscoverPage page, uint version);
    Task SaveChangesAsync(CancellationToken ct);
}