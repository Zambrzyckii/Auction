namespace AuctionServer.Api.Tests.IntegrationTests.Smoke;

[Collection(SmokeCollection.Name)]
public class ProfilesSmokeTests(SmokeStageFixture stage)
{
    [Fact]
    public async Task GetOwnProfile_AfterRegistration_ShouldReturnRegisteredUsername()
    {
        var player = await stage.RegisterPlayerAsync();

        var profile = await SmokeStageFixture.PollAsync(player.Client, "/api/profiles/me", _ => true);

        Assert.Equal(player.UserId, profile.GetProperty("userId").GetGuid());
        Assert.Equal(player.Username, profile.GetProperty("username").GetString());
    }

    [Fact]
    public async Task SearchProfiles_ByUsername_ShouldFindThePlayer()
    {
        var player = await stage.RegisterPlayerAsync();

        var results = await SmokeStageFixture.PollAsync(player.Client, $"/api/profiles/search?q={player.Username}",
            json => json.GetArrayLength() > 0);

        Assert.Contains(results.EnumerateArray(), result => result.GetProperty("userId").GetGuid() == player.UserId);
    }
}
