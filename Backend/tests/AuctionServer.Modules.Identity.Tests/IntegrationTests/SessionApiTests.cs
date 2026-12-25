using System.Net;
using System.Net.Http.Json;

namespace AuctionServer.Modules.Identity.Tests.IntegrationTests;

[Collection(HostIntegrationCollection.Name)]
public class SessionApiTests(CustomApi factory)
{
    [Fact]
    public async Task Login_WhenOidcIsDisabled_ShouldAnswer503()
    {
        var client = factory.CreateClient();

        var response = await client.PostAsJsonAsync(
            "/api/users/login", new { email = "player@test.com", password = "Password123!" });

        Assert.Equal(HttpStatusCode.ServiceUnavailable, response.StatusCode);
    }

    [Fact]
    public async Task Refresh_WhenOidcIsDisabled_ShouldAnswer503()
    {
        var client = factory.CreateClient();

        var response = await client.PostAsJsonAsync("/api/users/refresh", new { refreshToken = "presented-refresh" });

        Assert.Equal(HttpStatusCode.ServiceUnavailable, response.StatusCode);
    }

    [Fact]
    public async Task Logout_WhenOidcIsDisabled_ShouldAnswer200()
    {
        var client = factory.CreateClient();

        var response = await client.PostAsJsonAsync("/api/users/logout", new { refreshToken = "presented-refresh" });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }
}
