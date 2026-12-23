using System.Net;

namespace AuctionServer.Api.Tests.IntegrationTests.Gateway;

[Collection(GatewayCollection.Name)]
public class GatewayKeycloakRouteTests(GatewayFixture gateway) : IClassFixture<GatewayFixture>
{
    [Theory]
    [InlineData("/auth/admin/master/console/")]
    [InlineData("/auth/realms/master/.well-known/openid-configuration")]
    [InlineData("/auth/realms/auctionserver/account/")]
    [InlineData("/auth/health/ready")]
    public async Task Path_WhenOutsideTheLoginFlow_ShouldNotBeRouted(string path)
    {
        using var client = gateway.CreateClient();

        var response = await client.GetAsync(path);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    // No Keycloak runs behind this gateway, so a request that passes the limit ends as 502.
    [Fact]
    public async Task Token_WhenFloodExceedsBurst_ShouldReturn429()
    {
        using var client = gateway.CreateClient();

        var responses = await Task.WhenAll(Enumerable.Range(0, 15).Select(_ => client.PostAsync(
            "/auth/realms/auctionserver/protocol/openid-connect/token", new StringContent(""))));

        Assert.Contains(responses, response => response.StatusCode == HttpStatusCode.BadGateway);
        Assert.Contains(responses, response => response.StatusCode == HttpStatusCode.TooManyRequests);
    }
}
