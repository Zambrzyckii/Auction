using System.Net;

namespace AuctionServer.Api.Tests.IntegrationTests.Smoke;

[Collection(SmokeCollection.Name)]
public class HealthSmokeTests(SmokeStageFixture stage)
{
    [Fact]
    public async Task Ready_WhenAllModulesAreMigrated_ShouldReturnHealthy()
    {
        var response = await stage.CreateClient().GetAsync("/health/ready");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("Healthy", await response.Content.ReadAsStringAsync());
    }
}
