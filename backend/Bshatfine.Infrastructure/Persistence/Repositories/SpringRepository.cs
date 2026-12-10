using Bshatfine.Application.Abstractions;
using Bshatfine.Application.Common;
using Bshatfine.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace Bshatfine.Infrastructure.Persistence.Repositories;

public class SpringRepository(AppDbContext db) : ISpringRepository
{
    private const string ConflictMessage =
        "This spring was changed by someone else. Reload to see the latest version, then apply your changes again.";

    public Task<List<Spring>> GetAllAsync(CancellationToken ct) =>
        db.Springs
            .AsNoTracking()
            .Include(s => s.Photos)
            .OrderBy(s => s.DisplayOrder).ThenBy(s => s.Id) // ThenBy: same order every time
            .ToListAsync(ct);

    public Task<List<Spring>> GetPublishedAsync(CancellationToken ct) =>
        db.Springs
            .AsNoTracking()
            .Include(s => s.Photos)
            .Where(s => s.IsPublished)
            .OrderBy(s => s.DisplayOrder).ThenBy(s => s.Id)
            .ToListAsync(ct);

    public Task<Spring?> GetPublishedByIdAsync(Guid id, CancellationToken ct) =>
    db.Springs
        .AsNoTracking()
        .Include(s => s.Photos)
        .FirstOrDefaultAsync(s => s.Id == id && s.IsPublished, ct);

    public Task<Spring?> GetByIdAsync(Guid id, CancellationToken ct) =>
        db.Springs
            .Include(s => s.Photos)
            .FirstOrDefaultAsync(s => s.Id == id, ct);

    public async Task<int> GetNextDisplayOrderAsync(CancellationToken ct) =>
        (await db.Springs.MaxAsync(s => (int?)s.DisplayOrder, ct) ?? -1) + 1;

    public Task<Spring?> GetNeighbourAsync(Spring spring, int direction, CancellationToken ct)
    {
        var others = db.Springs.Where(s => s.Id != spring.Id);

        return direction < 0
            // the closest spring ABOVE (smaller order number)
            ? others.Where(s => s.DisplayOrder <= spring.DisplayOrder)
                .OrderByDescending(s => s.DisplayOrder).ThenByDescending(s => s.Id)
                .FirstOrDefaultAsync(ct)
            // the closest spring BELOW (bigger order number)
            : others.Where(s => s.DisplayOrder >= spring.DisplayOrder)
                .OrderBy(s => s.DisplayOrder).ThenBy(s => s.Id)
                .FirstOrDefaultAsync(ct);
    }

    public void Add(Spring spring) => db.Springs.Add(spring);

    public void Remove(Spring spring) => db.Springs.Remove(spring);

    public void SetExpectedVersion(Spring spring, uint version) =>
        db.Entry(spring).Property(s => s.Version).OriginalValue = version;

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
    }
}