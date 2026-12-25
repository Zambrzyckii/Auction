using System.IdentityModel.Tokens.Jwt;
using System.Net;
using System.Net.Http.Headers;
using System.Security.Claims;
using System.Text;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;

namespace AuctionServer.Api.Tests.Authentication;

public class BearerSchemeTests
{
    private const string RetiredKey = "bearer-scheme-tests-retired-key-long-enough-for-hmac-sha256";
    private const string RetiredIssuer = "AuctionServer";
    private const string Authority = "https://game.example/auth/realms/auctionserver";
    private const string InternalIssuer = "http://127.0.0.1:1/auth/realms/auctionserver";
    private const string MetadataAddress = InternalIssuer + "/.well-known/openid-configuration";

    private static WebApplicationFactory<Program> CreateFactory(
        bool oidcEnabled, Action<IServiceCollection>? configureServices = null) =>
        new WebApplicationFactory<Program>().WithWebHostBuilder(host =>
        {
            host.UseEnvironment("Production");
            host.UseSetting("ConnectionStrings:DefaultConnection",
                "Host=127.0.0.1;Port=1;Database=none;Username=none;Password=none");
            host.UseSetting("Oidc:Enabled", oidcEnabled.ToString());
            host.UseSetting("Oidc:Authority", Authority);
            host.UseSetting("Oidc:MetadataAddress", MetadataAddress);
            host.UseSetting("Oidc:AdminAddress", "http://127.0.0.1:1/admin/realms/auctionserver");
            host.UseSetting("Oidc:TokenAddress", "http://127.0.0.1:1/realms/auctionserver/protocol/openid-connect/token");
            host.UseSetting("Oidc:AdminClientId", "api-service");
            host.UseSetting("Oidc:AdminClientSecret", "admin-client-secret");
            host.UseSetting("Oidc:RevocationAddress", "http://127.0.0.1:1/realms/auctionserver/protocol/openid-connect/revoke");
            host.UseSetting("Oidc:LoginClientId", "game-login");
            host.UseSetting("Oidc:LoginClientSecret", "login-client-secret");
            if (configureServices is not null) host.ConfigureTestServices(configureServices);
        });

    private static string CreateSymmetricToken(string issuer)
    {
        var handler = new JwtSecurityTokenHandler();
        var descriptor = new SecurityTokenDescriptor
        {
            Subject = new ClaimsIdentity([
                new Claim(ClaimTypes.NameIdentifier, Guid.NewGuid().ToString()),
                new Claim(ClaimTypes.Role, "User")
            ]),
            Issuer = issuer,
            Audience = "AuctionServer.Client",
            Expires = DateTime.UtcNow.AddMinutes(5),
            SigningCredentials = new SigningCredentials(
                new SymmetricSecurityKey(Encoding.UTF8.GetBytes(RetiredKey)), SecurityAlgorithms.HmacSha256Signature)
        };
        return handler.WriteToken(handler.CreateToken(descriptor));
    }

    private static async Task<HttpResponseMessage> OpenStreamAsync(HttpClient client, string token)
    {
        var request = new HttpRequestMessage(HttpMethod.Get, "/api/push");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return await client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead);
    }

    [Theory]
    [InlineData(RetiredIssuer)]
    [InlineData(Authority)]
    [InlineData(InternalIssuer)]
    public async Task Token_WhenSignedWithASymmetricKey_ShouldAnswer401(string issuer)
    {
        await using var factory = CreateFactory(oidcEnabled: true);
        using var client = factory.CreateClient();

        using var response = await OpenStreamAsync(client, CreateSymmetricToken(issuer));

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Theory]
    [InlineData("not-a-token")]
    [InlineData("a.b.c")]
    [InlineData("eyJhbGciOiJIUzI1NiJ9.bm90LWpzb24.c2ln")]
    [InlineData("eyJhbGciOiJIUzI1NiJ9.e30.c2ln")]
    [InlineData("eyJhbGciOiJkaXIifQ.a.YQ.YQ.YQ")]
    public async Task Bearer_WhenTokenIsMalformed_ShouldAnswer401(string token)
    {
        await using var factory = CreateFactory(oidcEnabled: true);
        using var client = factory.CreateClient();

        using var response = await OpenStreamAsync(client, token);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task Token_WhenOidcIsDisabled_ShouldAnswer401()
    {
        await using var factory = CreateFactory(oidcEnabled: false);
        using var client = factory.CreateClient();

        using var response = await OpenStreamAsync(client, CreateSymmetricToken(Authority));

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task Token_WhenKeycloakIsUnreachable_ShouldAnswer401()
    {
        var keycloak = new UnreachableKeycloak();
        await using var factory = CreateFactory(oidcEnabled: true, services => services.Configure<JwtBearerOptions>(
            JwtBearerDefaults.AuthenticationScheme, options => options.BackchannelHttpHandler = keycloak));
        using var client = factory.CreateClient();

        using var response = await OpenStreamAsync(client, CreateSymmetricToken(Authority));

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.True(keycloak.Requests > 0);
    }

    [Fact]
    public async Task BearerScheme_WhenOidcIsEnabled_ShouldFetchKeysInternallyAndValidateThePublicIssuer()
    {
        await using var factory = CreateFactory(oidcEnabled: true);

        var options = factory.Services.GetRequiredService<IOptionsMonitor<JwtBearerOptions>>()
            .Get(JwtBearerDefaults.AuthenticationScheme);

        Assert.Equal(MetadataAddress, options.MetadataAddress);
        Assert.Equal(Authority, options.TokenValidationParameters.ValidIssuer);
        var claimMap = options.TokenHandlers.OfType<JsonWebTokenHandler>().Single().InboundClaimTypeMap;
        Assert.False(claimMap.ContainsKey("sub"));
        Assert.Equal(ClaimTypes.NameIdentifier, claimMap["nameid"]);
    }

    [Fact]
    public async Task Schemes_WhenTheHostStarts_ShouldHoldASingleJwtBearerScheme()
    {
        await using var factory = CreateFactory(oidcEnabled: true);

        var schemes = await factory.Services.GetRequiredService<IAuthenticationSchemeProvider>().GetAllSchemesAsync();

        var jwtScheme = Assert.Single(schemes, scheme => scheme.HandlerType == typeof(JwtBearerHandler));
        Assert.Equal(JwtBearerDefaults.AuthenticationScheme, jwtScheme.Name);
    }

    private sealed class UnreachableKeycloak : HttpMessageHandler
    {
        private int _requests;

        public int Requests => _requests;

        protected override Task<HttpResponseMessage> SendAsync(
            HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Interlocked.Increment(ref _requests);
            throw new HttpRequestException("Keycloak is unreachable");
        }
    }
}
