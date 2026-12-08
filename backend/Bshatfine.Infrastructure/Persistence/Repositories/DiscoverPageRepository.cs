using Bshatfine.Application.Abstractions;
using Bshatfine.Application.Common;
using Bshatfine.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Bshatfine.Infrastructure.Persistence.Repositories;

public class DiscoverPageRepository(AppDbContext db) : IDiscoverPageRepository
{
    private const string ConflictMessage =
        "The Discover page was changed by someone else. Reload to see the latest version, then apply your changes again.";

    public Task<DiscoverPage?> GetAsync(CancellationToken ct) =>
        db.DiscoverPage.FirstOrDefaultAsync(p => p.Id == DiscoverPage.SingletonId, ct);

    public Task<DiscoverPage?> GetReadOnlyAsync(CancellationToken ct) =>
        db.DiscoverPage.AsNoTracking().FirstOrDefaultAsync(p => p.Id == DiscoverPage.SingletonId, ct);

    public void Add(DiscoverPage page) => db.DiscoverPage.Add(page);

    public void SetExpectedVersion(DiscoverPage page, uint version) =>
        db.Entry(page).Property(p => p.Version).OriginalValue = version;

    public async Task SaveChangesAsync(CancellationToken ct)
    {
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            // Someone saved a newer version since this one was loaded
            throw new ConcurrencyConflictException(ConflictMessage);
        }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
        {
            // Two Admins saved the very first version at the same moment
            throw new ConcurrencyConflictException(ConflictMessage);
        }
    }
}