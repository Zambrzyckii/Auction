using AuctionServer.Api.Infrastructure.Authentication;
using Microsoft.Extensions.Configuration;

namespace AuctionServer.Api.Tests.Authentication;

public class OidcOptionsTests
{
    private const string Authority = "https://game.example/auth/realms/auctionserver";
    private const string MetadataAddress =
        "http://keycloak:8080/auth/realms/auctionserver/.well-known/openid-configuration";
    private const string AdminAddress = "http://keycloak:8080/auth/admin/realms/auctionserver";
    private const string TokenAddress =
        "http://keycloak:8080/auth/realms/auctionserver/protocol/openid-connect/token";
    private const string RevocationAddress =
        "http://keycloak:8080/auth/realms/auctionserver/protocol/openid-connect/revoke";

    private static IConfiguration BuildConfiguration(params (string Key, string Value)[] pairs)
    {
        return new ConfigurationBuilder()
            .AddInMemoryCollection(pairs.ToDictionary(p => $"Oidc:{p.Key}", string? (p) => p.Value))
            .Build();
    }

    private static (string Key, string Value)[] ValidPairs(params (string Key, string Value)[] overrides)
    {
        var pairs = new Dictionary<string, string>
        {
            ["Enabled"] = "true",
            ["Authority"] = Authority,
            ["Audience"] = "AuctionServer.Client",
            ["MetadataAddress"] = MetadataAddress,
            ["AdminAddress"] = AdminAddress,
            ["TokenAddress"] = TokenAddress,
            ["RevocationAddress"] = RevocationAddress,
            ["AdminClientId"] = "api-service",
            ["AdminClientSecret"] = "admin-client-secret",
            ["LoginClientId"] = "game-login",
            ["LoginClientSecret"] = "login-client-secret"
        };
        foreach (var (key, value) in overrides) pairs[key] = value;
        return pairs.Select(p => (p.Key, p.Value)).ToArray();
    }

    [Fact]
    public void Load_WhenSectionIsMissing_ShouldDefaultToDisabled()
    {
        var options = OidcOptions.Load(new ConfigurationBuilder().Build());

        Assert.False(options.Enabled);
    }

    [Fact]
    public void Load_WhenDisabled_ShouldSkipValidation()
    {
        var configuration = BuildConfiguration(("Enabled", "false"), ("Authority", "not-a-url"));

        var options = OidcOptions.Load(configuration);

        Assert.False(options.Enabled);
    }

    [Fact]
    public void Load_WhenOnlyTheSecretIsPresent_ShouldStayDisabled()
    {
        var configuration = BuildConfiguration(("AdminClientSecret", "admin-client-secret"));

        var options = OidcOptions.Load(configuration);

        Assert.False(options.Enabled);
    }

    [Fact]
    public void Load_WhenEnabledAndValid_ShouldReturnOptions()
    {
        var configuration = BuildConfiguration(ValidPairs());

        var options = OidcOptions.Load(configuration);

        Assert.True(options.Enabled);
        Assert.Equal(Authority, options.Authority);
        Assert.Equal("AuctionServer.Client", options.Audience);
        Assert.Equal(MetadataAddress, options.MetadataAddress);
        Assert.Equal(AdminAddress, options.AdminAddress);
        Assert.Equal(TokenAddress, options.TokenAddress);
        Assert.Equal(RevocationAddress, options.RevocationAddress);
        Assert.Equal("api-service", options.AdminClientId);
        Assert.Equal("admin-client-secret", options.AdminClientSecret);
        Assert.Equal("game-login", options.LoginClientId);
        Assert.Equal("login-client-secret", options.LoginClientSecret);
        Assert.False(options.ImportUsersOnStartup);
    }

    [Fact]
    public void Load_WhenImportUsersOnStartupIsSet_ShouldReturnIt()
    {
        var configuration = BuildConfiguration(ValidPairs(("ImportUsersOnStartup", "true")));

        var options = OidcOptions.Load(configuration);

        Assert.True(options.ImportUsersOnStartup);
    }

    [Theory]
    [InlineData("Authority", " ")]
    [InlineData("Authority", "not-a-url")]
    [InlineData("Authority", "ftp://game.example/auth")]
    [InlineData("MetadataAddress", " ")]
    [InlineData("MetadataAddress", "keycloak:8080")]
    [InlineData("AdminAddress", "keycloak:8080")]
    [InlineData("TokenAddress", "not-a-url")]
    [InlineData("RevocationAddress", "not-a-url")]
    public void Load_WhenAddressIsInvalid_ShouldThrow(string key, string address)
    {
        var configuration = BuildConfiguration(ValidPairs((key, address)));

        var exception = Assert.Throws<InvalidOperationException>(() => OidcOptions.Load(configuration));

        Assert.Contains($"Oidc:{key}", exception.Message);
    }

    [Theory]
    [InlineData("Authority")]
    [InlineData("Audience")]
    [InlineData("MetadataAddress")]
    [InlineData("AdminAddress")]
    [InlineData("TokenAddress")]
    [InlineData("RevocationAddress")]
    [InlineData("AdminClientId")]
    [InlineData("AdminClientSecret")]
    [InlineData("LoginClientId")]
    [InlineData("LoginClientSecret")]
    public void Load_WhenAKeyIsMissing_ShouldThrow(string key)
    {
        var configuration = BuildConfiguration(ValidPairs().Where(pair => pair.Key != key).ToArray());

        var exception = Assert.Throws<InvalidOperationException>(() => OidcOptions.Load(configuration));

        Assert.Contains($"Oidc:{key}", exception.Message);
    }
}
