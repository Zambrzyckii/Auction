using AuctionServer.Api.Infrastructure.UserImport;
using Microsoft.AspNetCore.Builder;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;

namespace AuctionServer.Api.Tests.UserImport;

public class UserImportExtensionsTests
{
    private static WebApplicationBuilder CreateBuilder(string oidcEnabled, string importUsersOnStartup)
    {
        var builder = WebApplication.CreateBuilder();
        builder.Configuration["Oidc:Enabled"] = oidcEnabled;
        builder.Configuration["Oidc:ImportUsersOnStartup"] = importUsersOnStartup;
        builder.Configuration["Oidc:Authority"] = "https://game.example/auth/realms/auctionserver";
        builder.Configuration["Oidc:Audience"] = "AuctionServer.Client";
        builder.Configuration["Oidc:MetadataAddress"] = "http://keycloak:8080/auth/realms/auctionserver/.well-known/openid-configuration";
        builder.Configuration["Oidc:AdminAddress"] = "http://keycloak:8080/auth/admin/realms/auctionserver";
        builder.Configuration["Oidc:TokenAddress"] = "http://keycloak:8080/auth/realms/auctionserver/protocol/openid-connect/token";
        builder.Configuration["Oidc:AdminClientId"] = "api-service";
        builder.Configuration["Oidc:AdminClientSecret"] = "admin-client-secret";
        builder.Configuration["Oidc:RevocationAddress"] = "http://keycloak:8080/auth/realms/auctionserver/protocol/openid-connect/revoke";
        builder.Configuration["Oidc:LoginClientId"] = "game-login";
        builder.Configuration["Oidc:LoginClientSecret"] = "login-client-secret";
        return builder;
    }

    [Fact]
    public void AddUserImport_WhenSectionIsMissing_ShouldNotRegisterTheImporter()
    {
        var builder = WebApplication.CreateBuilder();

        builder.AddUserImport();
        using var app = builder.Build();

        Assert.DoesNotContain(app.Services.GetServices<IHostedService>(), service => service is UserImporter);
    }

    [Theory]
    [InlineData("true", "false")]
    [InlineData("false", "true")]
    public void AddUserImport_WhenOidcOrTheFlagIsOff_ShouldNotRegisterTheImporter(string oidcEnabled, string importUsersOnStartup)
    {
        var builder = CreateBuilder(oidcEnabled, importUsersOnStartup);

        builder.AddUserImport();
        using var app = builder.Build();

        Assert.DoesNotContain(app.Services.GetServices<IHostedService>(), service => service is UserImporter);
    }

    [Fact]
    public void AddUserImport_WhenOidcAndTheFlagAreOn_ShouldRegisterTheImporter()
    {
        var builder = CreateBuilder(oidcEnabled: "true", importUsersOnStartup: "true");

        builder.AddUserImport();
        using var app = builder.Build();

        Assert.Contains(app.Services.GetServices<IHostedService>(), service => service is UserImporter);
    }
}
