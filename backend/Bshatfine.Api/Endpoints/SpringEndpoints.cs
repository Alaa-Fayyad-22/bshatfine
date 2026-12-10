using Bshatfine.Application.Services;

namespace Bshatfine.Api.Endpoints;

public static class SpringEndpoints
{
    public static void MapSpringEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/springs", async (SpringService service, CancellationToken ct, string lang = "ar") =>
            Results.Ok(await service.GetPublishedAsync(lang, ct)))
            .AllowAnonymous();

        app.MapGet("/api/springs/{id:guid}", async (Guid id, SpringService service, CancellationToken ct, string lang = "ar") =>
        {
            var place = await service.GetPublishedByIdAsync(id, lang, ct);
            return place is null ? Results.NotFound() : Results.Ok(place);
        }).AllowAnonymous();
    }
}