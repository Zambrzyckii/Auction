using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using AuctionServer.Modules.Identity.Application.Tokens;
using AuctionServer.Modules.Identity.Domain.Entities;
using AuctionServer.Modules.Identity.Domain.Exceptions;
using Microsoft.Extensions.Configuration;
using Microsoft.IdentityModel.Tokens;

namespace AuctionServer.Modules.Identity.Tests.Application;

public class JwtTokenFactoryTests
{
    private const string JwtKey = "unit-tests-signing-key-1234567890-abc";
    private const string Issuer = "AuctionServer";
    private const string Audience = "AuctionServer.Client";

    private static User CreateUser(Role role = Role.User)
    {
        var user = new User("user@test.com", "fake-password-hash", "username", "Jan", "Kowalski", new DateOnly(2000, 1, 1));
        user.ChangeRole(role);
        return user;
    }

    private static JwtTokenFactory CreateFactory(string? jwtKey = JwtKey) =>
        new(new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["Jwt:Key"] = jwtKey,
            ["Jwt:Issuer"] = Issuer,
            ["Jwt:Audience"] = Audience
        }).Build());

    private static ClaimsPrincipal Validate(string token, string key, out SecurityToken validated) =>
        new JwtSecurityTokenHandler().ValidateToken(token, new TokenValidationParameters
        {
            ValidateIssuerSigningKey = true,
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(key)),
            ValidIssuer = Issuer,
            ValidAudience = Audience,
            ClockSkew = TimeSpan.Zero
        }, out validated);

    [Fact]
    public void Create_ShouldEmitEmailPublicIdAndRoleClaims()
    {
        var user = CreateUser(Role.Admin);

        var principal = Validate(CreateFactory().Create(user), JwtKey, out _);

        Assert.Equal(user.Email, principal.FindFirstValue(ClaimTypes.Name));
        Assert.Equal(user.PublicUserId.ToString(), principal.FindFirstValue(ClaimTypes.NameIdentifier));
        Assert.Equal(nameof(Role.Admin), principal.FindFirstValue(ClaimTypes.Role));
    }

    [Fact]
    public void Create_ShouldNotLeakThePasswordHashIntoTheToken()
    {
        var user = CreateUser();

        var token = new JwtSecurityTokenHandler().ReadJwtToken(CreateFactory().Create(user));

        Assert.DoesNotContain(token.Claims, c => c.Value.Contains(user.PasswordHash));
    }

    [Fact]
    public void Create_ShouldSignTheTokenWithTheConfiguredKeyOnly()
    {
        var token = CreateFactory().Create(CreateUser());

        Validate(token, JwtKey, out _);
        Assert.ThrowsAny<SecurityTokenException>(() => Validate(token, "another-signing-key-1234567890-abcdef", out _));
    }

    [Theory]
    [InlineData(Role.User, 15)]
    [InlineData(Role.Admin, 15)]
    [InlineData(Role.Bot, 24 * 60)]
    public void Create_ShouldSetLifetimeByRole(Role role, int expectedMinutes)
    {
        var token = CreateFactory().Create(CreateUser(role));

        Validate(token, JwtKey, out var validated);

        Assert.InRange(validated.ValidTo,
            DateTime.UtcNow.AddMinutes(expectedMinutes - 1),
            DateTime.UtcNow.AddMinutes(expectedMinutes + 1));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("0123456789012345678901234567890")]
    public void Create_WhenKeyIsMissingOrShorterThan32Characters_ShouldThrowMissingConfiguration(string? key)
    {
        Assert.Throws<IdentityException.MissingConfigurationException>(() => CreateFactory(key).Create(CreateUser()));
    }

    [Fact]
    public void Create_WhenKeyHasExactly32Characters_ShouldSucceed()
    {
        var key = new string('k', 32);

        var token = CreateFactory(key).Create(CreateUser());

        Validate(token, key, out _);
    }
}
