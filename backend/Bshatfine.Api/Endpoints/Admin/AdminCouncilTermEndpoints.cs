using Bshatfine.Api.Security;
using Bshatfine.Application.Dtos;
using Bshatfine.Application.Security;
using Bshatfine.Application.Services;

namespace Bshatfine.Api.Endpoints.Admin;

public static class AdminCouncilTermEndpoints
{
    public static void MapAdminCouncilTermEndpoints(this IEndpointRouteBuilder app)
    {
        // Editors and Admins (like news and places)
        var group = app.MapGroup("/council-terms");

        group.MapGet("/", async (CouncilTermService service, CancellationToken ct) =>
            Results.Ok(await service.GetAllForAdminAsync(ct)));

        group.MapGet("/{id:guid}", async (Guid id, CouncilTermService service, CancellationToken ct) =>
        {
            var term = await service.GetForAdminAsync(id, ct);
            return term is null ? Results.NotFound() : Results.Ok(term);
        });

        group.MapPost("/", async (CreateCouncilTermRequest request, CouncilTermService service, CancellationToken ct) =>
        {
            var created = await service.CreateAsync(request, ct);
            return Results.Created($"/api/admin/council-terms/{created.Id}", created);
        });

        group.MapPut("/{id:guid}", async (Guid id, UpdateCouncilTermRequest request, CouncilTermService service, CancellationToken ct) =>
        {
            var term = await service.UpdateAsync(id, request, ct);
            return term is null ? Results.NotFound() : Results.Ok(term);
        });

        group.MapPost("/{id:guid}/publish", async (Guid id, CouncilTermService service, CancellationToken ct) =>
        {
            var term = await service.PublishAsync(id, publish: true, ct);
            return term is null ? Results.NotFound() : Results.Ok(term);
        });

        group.MapPost("/{id:guid}/unpublish", async (Guid id, CouncilTermService service, CancellationToken ct) =>
        {
            var term = await service.PublishAsync(id, publish: false, ct);
            return term is null ? Results.NotFound() : Results.Ok(term);
        });

        group.MapDelete("/{id:guid}", async (Guid id, CouncilTermService service, CancellationToken ct) =>
            await service.DeleteAsync(id, ct) ? Results.NoContent() : Results.NotFound());

        // Election day: Admins only, because it closes the current council
        group.MapPost("/start-new-term", async (StartNewTermRequest request, CouncilTermService service, CancellationToken ct) =>
        {
            var created = await service.StartNewTermAsync(request, ct);
            return Results.Created($"/api/admin/council-terms/{created.Id}", created);
        }).RequireAuthorization(Policies.AdminOnly);
    }
}