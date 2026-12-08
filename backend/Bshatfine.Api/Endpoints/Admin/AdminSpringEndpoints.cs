using Bshatfine.Application.Dtos;
using Bshatfine.Application.Services;
using Bshatfine.Api.Security;

namespace Bshatfine.Api.Endpoints.Admin;

public static class AdminSpringEndpoints
{
    public static void MapAdminSpringEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/springs");

        group.MapGet("/", async (SpringService service, CancellationToken ct) =>
            Results.Ok(await service.GetAllForAdminAsync(ct)));

        group.MapGet("/{id:guid}", async (Guid id, SpringService service, CancellationToken ct) =>
        {
            var spring = await service.GetForAdminAsync(id, ct);
            return spring is null ? Results.NotFound() : Results.Ok(spring);
        });

        group.MapPost("/", async (CreateSpringRequest request, SpringService service, CancellationToken ct) =>
        {
            var created = await service.CreateAsync(request, ct);
            return Results.Created($"/api/admin/springs/{created.Id}", created);
        });

        group.MapPut("/{id:guid}", async (Guid id, UpdateSpringRequest request, SpringService service, CancellationToken ct) =>
        {
            var spring = await service.UpdateAsync(id, request, ct);
            return spring is null ? Results.NotFound() : Results.Ok(spring);
        });

        group.MapPost("/{id:guid}/publish", async (Guid id, SpringService service, CancellationToken ct) =>
        {
            var spring = await service.PublishAsync(id, publish: true, ct);
            return spring is null ? Results.NotFound() : Results.Ok(spring);
        });

        group.MapPost("/{id:guid}/unpublish", async (Guid id, SpringService service, CancellationToken ct) =>
        {
            var spring = await service.PublishAsync(id, publish: false, ct);
            return spring is null ? Results.NotFound() : Results.Ok(spring);
        });

        group.MapPost("/{id:guid}/move", async (Guid id, string? direction, SpringService service, CancellationToken ct) =>
        {
            var spring = await service.MoveAsync(id, direction, ct);
            return spring is null ? Results.NotFound() : Results.Ok(spring);
        });

        group.MapDelete("/{id:guid}", async (Guid id, SpringService service, CancellationToken ct) =>
            await service.DeleteAsync(id, ct) ? Results.NoContent() : Results.NotFound());

        // ---------- Photos ----------
        group.MapPost("/{id:guid}/photos", async (Guid id, IFormFile file, SpringService service, CancellationToken ct) =>
        {
            await using var stream = file.OpenReadStream();
            var spring = await service.AddPhotoAsync(id, stream, file.Length, ct);
            return spring is null ? Results.NotFound() : Results.Ok(spring);
        }).DisableAntiforgery()
        .WithFormOptions(multipartBodyLengthLimit: 11 * 1024 * 1024)
        .RequireRateLimiting(RateLimitPolicies.Uploads);

        group.MapDelete("/{id:guid}/photos/{photoId:guid}", async (Guid id, Guid photoId, SpringService service, CancellationToken ct) =>
        {
            var spring = await service.RemovePhotoAsync(id, photoId, ct);
            return spring is null ? Results.NotFound() : Results.Ok(spring);
        });

        group.MapPost("/{id:guid}/photos/{photoId:guid}/move", async (Guid id, Guid photoId, string? direction,
            SpringService service, CancellationToken ct) =>
        {
            var spring = await service.MovePhotoAsync(id, photoId, direction, ct);
            return spring is null ? Results.NotFound() : Results.Ok(spring);
        });
    }
}