using Bshatfine.Application.Dtos;
using Bshatfine.Application.Security;
using Bshatfine.Application.Services;

namespace Bshatfine.Api.Endpoints.Admin;

public static class AdminDiscoverPageEndpoints
{
    public static void MapAdminDiscoverPageEndpoints(this IEndpointRouteBuilder admin)
    {
        var group = admin.MapGroup("/discover-page").RequireAuthorization(Policies.AdminOnly);

        group.MapGet("/", async (DiscoverPageService service, CancellationToken ct) =>
            Results.Ok(await service.GetForAdminAsync(ct)));

        group.MapPut("/", async (UpdateDiscoverPageRequest request, DiscoverPageService service, CancellationToken ct) =>
            Results.Ok(await service.UpdateAsync(request, ct)));
    }
}