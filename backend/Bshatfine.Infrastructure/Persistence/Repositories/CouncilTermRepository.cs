using Bshatfine.Application.Abstractions;
using Bshatfine.Application.Common;
using Bshatfine.Domain.Entities;
using Bshatfine.Domain.Exceptions;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Bshatfine.Infrastructure.Persistence.Repositories;

public class CouncilTermRepository(AppDbContext db) : ICouncilTermRepository
{
    private const string ConflictMessage =
        "This term was changed by someone else. Reload to see the latest version, then apply your changes again.";
    private const string OneOpenCouncilIndex = "IX_CouncilTerms_OneOpenCouncil";

    // Two lists per term: AsSplitQuery loads terms, achievements and members in 3 simple
    // queries instead of one huge joined result (still a fixed number, no N+1)
    private IQueryable<CouncilTerm> WithDetails() =>
        db.CouncilTerms
            .Include(t => t.Achievements)
            .Include(t => t.Members)
            .AsSplitQuery();

    public Task<List<CouncilTerm>> GetPublishedAsync(CancellationToken ct) =>
        WithDetails()
            .AsNoTracking()
            .Where(t => t.IsPublished)
            .OrderBy(t => t.StartYear).ThenBy(t => t.IsCommittee).ThenBy(t => t.Id)
            .ToListAsync(ct);

    public Task<List<CouncilTerm>> GetAllAsync(CancellationToken ct) =>
        WithDetails()
            .AsNoTracking()
            .OrderBy(t => t.StartYear).ThenBy(t => t.IsCommittee).ThenBy(t => t.Id)
            .ToListAsync(ct);

    public Task<CouncilTerm?> GetByIdAsync(Guid id, CancellationToken ct) =>
        WithDetails().FirstOrDefaultAsync(t => t.Id == id, ct);

    public Task<CouncilTerm?> GetOpenCouncilAsync(CancellationToken ct) =>
        WithDetails().FirstOrDefaultAsync(t => t.EndYear == null && !t.IsCommittee, ct);

    public void Add(CouncilTerm term) => db.CouncilTerms.Add(term);

    public void Remove(CouncilTerm term) => db.CouncilTerms.Remove(term);

    public void SetExpectedVersion(CouncilTerm term, uint version) =>
        db.Entry(term).Property(t => t.Version).OriginalValue = version;

    // Runs several saves as one: if anything fails, nothing is kept
    public async Task RunInTransactionAsync(Func<Task> work, CancellationToken ct)
    {
        var strategy = db.Database.CreateExecutionStrategy();
        await strategy.ExecuteAsync(async () =>
        {
            await using var tx = await db.Database.BeginTransactionAsync(ct);
            await work();
            await tx.CommitAsync(ct);
        });
    }

    public async Task SaveChangesAsync(CancellationToken ct)
    {
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            throw new ConcurrencyConflictException(ConflictMessage);
        }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException
            { SqlState: PostgresErrorCodes.UniqueViolation, ConstraintName: OneOpenCouncilIndex })
        {
            // The database refused a second council without an end year
            throw new DomainException(
                "Only one council can be in office (without an end year). Give the current council an end year, or use \"Start a new council term\".");
        }
    }
}