using System.IdentityModel.Tokens.Jwt;
using System.Net;
using System.Net.Http.Headers;
using System.Security.Claims;
using System.Security.Cryptography;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.IdentityModel.Protocols;
using Microsoft.IdentityModel.Protocols.OpenIdConnect;
using Microsoft.IdentityModel.Tokens;

namespace AuctionServer.Api.Tests.Authentication;

public class OidcSchemeTests
{
    private const string Authority = "https://game.example/auth/realms/auctionserver";
    private const string Audience = "AuctionServer.Client";
    private static readonly RsaSecurityKey SigningKey = new(RSA.Create(2048)) { KeyId = "oidc-scheme-tests" };

    private static WebApplicationFactory<Program> CreateFactory() =>
        new WebApplicationFactory<Program>().WithWebHostBuilder(host =>
        {
            host.UseEnvironment("Production");
            host.UseSetting("ConnectionStrings:DefaultConnection",
                "Host=127.0.0.1;Port=1;Database=none;Username=none;Password=none");
            host.UseSetting("Oidc:Enabled", "true");
            host.UseSetting("Oidc:Authority", Authority);
            host.UseSetting("Oidc:MetadataAddress", "http://127.0.0.1:1/.well-known/openid-configuration");
            host.UseSetting("Oidc:AdminAddress", "http://127.0.0.1:1/admin/realms/auctionserver");
            host.UseSetting("Oidc:TokenAddress", "http://127.0.0.1:1/realms/auctionserver/protocol/openid-connect/token");
            host.UseSetting("Oidc:AdminClientId", "api-service");
            host.UseSetting("Oidc:AdminClientSecret", "admin-client-secret");
            host.UseSetting("Oidc:RevocationAddress", "http://127.0.0.1:1/realms/auctionserver/protocol/openid-connect/revoke");
            host.UseSetting("Oidc:LoginClientId", "game-login");
            host.UseSetting("Oidc:LoginClientSecret", "login-client-secret");
            host.ConfigureTestServices(services => services.PostConfigure<JwtBearerOptions>(
                JwtBearerDefaults.AuthenticationScheme, options => options.ConfigurationManager = StaticKeys()));
        });

    private static StaticConfigurationManager<OpenIdConnectConfiguration> StaticKeys()
    {
        var configuration = new OpenIdConnectConfiguration { Issuer = Authority };
        configuration.SigningKeys.Add(SigningKey);
        return new StaticConfigurationManager<OpenIdConnectConfiguration>(configuration);
    }

    private static string CreateToken(params Claim[] claims) =>
        CreateToken(Audience, DateTime.UtcNow.AddMinutes(5), claims);

    private static string CreateToken(string audience, DateTime expires, params Claim[] claims) =>
        CreateToken(Authority, audience, expires, claims);

    private static string CreateToken(string issuer, string audience, DateTime expires, params Claim[] claims)
    {
        var handler = new JwtSecurityTokenHandler();
        var descriptor = new SecurityTokenDescriptor
        {
            Subject = new ClaimsIdentity(claims),
            Issuer = issuer,
            Audience = audience,
            NotBefore = expires.AddMinutes(-15),
            Expires = expires,
            SigningCredentials = new SigningCredentials(SigningKey, SecurityAlgorithms.RsaSha256)
        };
        return handler.WriteToken(handler.CreateToken(descriptor));
    }

    private static async Task<HttpResponseMessage> OpenStreamAsync(HttpClient client, string token)
    {
        var request = new HttpRequestMessage(HttpMethod.Get, "/api/push");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return await client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead);
    }

    [Fact]
    public async Task KeycloakToken_WhenItCarriesNameId_ShouldPass()
    {
        await using var factory = CreateFactory();
        using var client = factory.CreateClient();
        var token = CreateToken(
            new Claim("sub", Guid.NewGuid().ToString()), new Claim("nameid", Guid.NewGuid().ToString()));

        using var response = await OpenStreamAsync(client, token);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    [Fact]
    public async Task KeycloakToken_WhenItCarriesOnlySub_ShouldAnswer401()
    {
        await using var factory = CreateFactory();
        using var client = factory.CreateClient();
        var token = CreateToken(new Claim("sub", Guid.NewGuid().ToString()));

        using var response = await OpenStreamAsync(client, token);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task KeycloakToken_WhenAudienceIsForeign_ShouldAnswer401()
    {
        await using var factory = CreateFactory();
        using var client = factory.CreateClient();
        var token = CreateToken(
            "other-client", DateTime.UtcNow.AddMinutes(5), new Claim("nameid", Guid.NewGuid().ToString()));

        using var response = await OpenStreamAsync(client, token);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Theory]
    [InlineData("https://other.example/auth/realms/auctionserver")]
    [InlineData("http://127.0.0.1:1/auth/realms/auctionserver")]
    public async Task KeycloakToken_WhenIssuerIsNotTheAuthority_ShouldAnswer401(string issuer)
    {
        await using var factory = CreateFactory();
        using var client = factory.CreateClient();
        var token = CreateToken(
            issuer, Audience, DateTime.UtcNow.AddMinutes(5), new Claim("nameid", Guid.NewGuid().ToString()));

        using var response = await OpenStreamAsync(client, token);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task KeycloakToken_WhenItHasExpired_ShouldAnswer401()
    {
        await using var factory = CreateFactory();
        using var client = factory.CreateClient();
        var token = CreateToken(
            Audience, DateTime.UtcNow.AddMinutes(-10), new Claim("nameid", Guid.NewGuid().ToString()));

        using var response = await OpenStreamAsync(client, token);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }
}
