using Bshatfine.Application.Services;

namespace Bshatfine.Api.Endpoints;

public static class DiscoverPageEndpoints
{
    public static void MapDiscoverPageEndpoints(this IEndpointRouteBuilder app) =>
        app.MapGet("/api/discover-page", async (DiscoverPageService service, CancellationToken ct, string lang = "ar") =>
            Results.Ok(await service.GetPublicAsync(lang, ct)))
            .AllowAnonymous();
}