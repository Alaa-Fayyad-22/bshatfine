using Bshatfine.Application.Services;

namespace Bshatfine.Api.Endpoints;

public static class SpringEndpoints
{
    public static void MapSpringEndpoints(this IEndpointRouteBuilder app) =>
        app.MapGet("/api/springs", async (SpringService service, CancellationToken ct, string lang = "ar") =>
            Results.Ok(await service.GetPublishedAsync(lang, ct)))
            .AllowAnonymous();
}