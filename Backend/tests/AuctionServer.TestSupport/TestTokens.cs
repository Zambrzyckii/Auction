using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.IdentityModel.Protocols;
using Microsoft.IdentityModel.Protocols.OpenIdConnect;
using Microsoft.IdentityModel.Tokens;

namespace AuctionServer.TestSupport;

public static class TestTokens
{
    public const string Issuer = "https://tests.example/auth/realms/auctionserver";
    private const string Audience = "AuctionServer.Client";
    private static readonly TimeSpan DefaultLifetime = TimeSpan.FromMinutes(15);
    private static readonly TimeSpan IssuedBefore = TimeSpan.FromMinutes(10);
    private static readonly RsaSecurityKey SigningKey = new(RSA.Create(2048)) { KeyId = "test-tokens" };

    public static IWebHostBuilder UseTestTokens(this IWebHostBuilder host)
    {
        host.UseSetting("Oidc:Authority", Issuer);
        return host.ConfigureTestServices(services =>
            services.PostConfigureAll<JwtBearerOptions>(options => options.ConfigurationManager = StaticKeys()));
    }

    public static string Mint(Guid userId, string role = "User") => Mint(userId, role, DefaultLifetime);

    public static string Mint(Guid userId, string role, TimeSpan lifetime)
    {
        var now = DateTime.UtcNow;
        var nameId = new Claim(ClaimTypes.NameIdentifier, userId.ToString());
        var roleClaim = new Claim(ClaimTypes.Role, role);
        var credentials = new SigningCredentials(SigningKey, SecurityAlgorithms.RsaSha256);
        var descriptor = new SecurityTokenDescriptor
        {
            Subject = new ClaimsIdentity([nameId, roleClaim]),
            Issuer = Issuer,
            Audience = Audience,
            NotBefore = now - IssuedBefore,
            IssuedAt = now - IssuedBefore,
            Expires = now + lifetime,
            SigningCredentials = credentials
        };
        var handler = new JwtSecurityTokenHandler();
        return handler.WriteToken(handler.CreateToken(descriptor));
    }

    private static StaticConfigurationManager<OpenIdConnectConfiguration> StaticKeys()
    {
        var configuration = new OpenIdConnectConfiguration { Issuer = Issuer };
        configuration.SigningKeys.Add(SigningKey);
        return new StaticConfigurationManager<OpenIdConnectConfiguration>(configuration);
    }
}
