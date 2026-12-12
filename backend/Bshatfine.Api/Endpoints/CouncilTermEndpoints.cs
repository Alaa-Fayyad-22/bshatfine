using Bshatfine.Application.Services;

namespace Bshatfine.Api.Endpoints;

public static class CouncilTermEndpoints
{
    public static void MapCouncilTermEndpoints(this IEndpointRouteBuilder app) =>
        app.MapGet("/api/council-terms", async (CouncilTermService service, CancellationToken ct, string lang = "ar") =>
            Results.Ok(await service.GetPublishedAsync(lang, ct)))
            .AllowAnonymous();
}