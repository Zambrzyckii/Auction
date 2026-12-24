using AuctionServer.Api.Infrastructure.Authentication;

namespace AuctionServer.Api.Infrastructure.UserImport;

public static class UserImportExtensions
{
    public static WebApplicationBuilder AddUserImport(this WebApplicationBuilder builder)
    {
        var oidc = OidcOptions.Load(builder.Configuration);

        if (!oidc.Enabled || !oidc.ImportUsersOnStartup) return builder;

        builder.Services.AddHostedService<UserImporter>();

        return builder;
    }
}
