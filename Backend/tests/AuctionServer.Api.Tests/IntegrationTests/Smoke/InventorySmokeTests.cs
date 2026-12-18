using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace AuctionServer.Api.Tests.IntegrationTests.Smoke;

[Collection(SmokeCollection.Name)]
public class InventorySmokeTests(SmokeStageFixture stage)
{
    [Fact]
    public async Task GetInventory_AfterRegistration_ShouldReturnStarterPack()
    {
        var player = await stage.RegisterPlayerAsync();

        var items = await SmokeStageFixture.PollAsync(player.Client, "/api/inventory", json => json.GetArrayLength() == 3);

        Assert.Contains(items.EnumerateArray(), item => item.GetProperty("name").GetString() == "Rusty Toolbox");
        Assert.All(items.EnumerateArray(), item => Assert.Equal("Available", item.GetProperty("status").GetString()));
    }

    [Fact]
    public async Task GrantItem_WhenCallerIsBot_ShouldAddItemToInventory()
    {
        var bot = await stage.RegisterBotAsync();

        var response = await bot.Client.PostAsJsonAsync("/api/inventory/items", new { Name = "Smoke Lamp", Rarity = "Rare" });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var itemId = (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("publicItemId").GetGuid();
        var items = await SmokeStageFixture.PollAsync(bot.Client, "/api/inventory",
            json => json.EnumerateArray().Any(item => item.GetProperty("publicItemId").GetGuid() == itemId));
        Assert.Contains(items.EnumerateArray(), item => item.GetProperty("name").GetString() == "Smoke Lamp");
    }
}
