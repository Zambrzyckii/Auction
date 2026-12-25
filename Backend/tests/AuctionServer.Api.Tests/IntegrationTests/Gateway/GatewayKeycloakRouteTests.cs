using System.Net;

namespace AuctionServer.Api.Tests.IntegrationTests.Gateway;

[Collection(GatewayCollection.Name)]
public class GatewayKeycloakRouteTests(GatewayFixture gateway) : IClassFixture<GatewayFixture>
{
    private const string TokenPath = "/auth/realms/auctionserver/protocol/openid-connect/token";

    [Theory]
    [InlineData("/auth/admin/master/console/")]
    [InlineData("/auth/realms/master/.well-known/openid-configuration")]
    [InlineData("/auth/realms/auctionserver/account/")]
    [InlineData("/auth/health/ready")]
    [InlineData("/auth/resources/")]
    [InlineData("/auth/realms/auctionserver/login-actions/authenticate")]
    [InlineData("/auth/realms/auctionserver/.well-known/openid-configuration")]
    [InlineData("/auth/realms/auctionserver/protocol/openid-connect/auth")]
    [InlineData("/auth/realms/auctionserver/protocol/openid-connect/certs")]
    [InlineData("/auth/realms/auctionserver/protocol/openid-connect/userinfo")]
    [InlineData("/auth/realms/master/account/..%2F..%2F..%2Frealms/auctionserver/protocol/openid-connect/token")]
    [InlineData("/auth/realms/master/account/..%2f..%2f..%2frealms/auctionserver/protocol/openid-connect/token")]
    [InlineData("/auth/realms/auctionserver/protocol/openid-connect/token%5C..%5Cuserinfo")]
    public async Task Path_WhenOutsideTheTokenEndpoint_ShouldNotBeRouted(string path)
    {
        using var client = gateway.CreateClient();

        var response = await client.GetAsync(path);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task Token_WhenFloodExceedsBurst_ShouldReturn429OnEveryTokenPath()
    {
        using var client = gateway.CreateClient();
        string[] paths = [TokenPath, TokenPath + "/"];

        var responses = await Task.WhenAll(Enumerable.Range(0, 30).Select(async index =>
        {
            var path = paths[index % paths.Length];
            using var response = await client.PostAsync(path, new StringContent(""));
            return (Path: path, response.StatusCode);
        }));

        Assert.Contains(responses, response => response.StatusCode == HttpStatusCode.BadGateway);
        Assert.All(paths, path => Assert.Contains(responses,
            response => response.Path == path && response.StatusCode == HttpStatusCode.TooManyRequests));
    }
}
