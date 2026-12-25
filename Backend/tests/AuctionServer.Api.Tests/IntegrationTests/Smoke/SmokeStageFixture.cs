using System.IdentityModel.Tokens.Jwt;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using AuctionServer.Modules.Identity.Application.Queries.GetUserIdByEmail;
using AuctionServer.TestSupport;
using MediatR;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;

namespace AuctionServer.Api.Tests.IntegrationTests.Smoke;

[CollectionDefinition(SmokeCollection.Name)]
public sealed class SmokeCollection : ICollectionFixture<SmokeStageFixture>
{
    public const string Name = "Smoke";
}

public sealed record SmokePlayer(Guid UserId, string Email, string Username, string? RefreshToken, HttpClient Client);

public sealed class SmokeStageFixture : SagaStage<Program>
{
    public const string BotsApiKey = "smoke-fake-bots-api-key";
    public const string Password = "Password1!";

    private static readonly TimeSpan PollTimeout = TimeSpan.FromSeconds(30);

    public SmokeStageFixture()
    {
        Host = Factory.WithWebHostBuilder(host => host.UseSetting("Bots:ApiKey", BotsApiKey).UseTestTokens());
    }

    public WebApplicationFactory<Program> Host { get; }

    public HttpClient CreateClient() => Host.CreateClient();

    public async Task<SmokePlayer> RegisterPlayerAsync()
    {
        var (email, username) = NewCredentials();

        var response = await CreateClient().PostAsJsonAsync("/api/users/register", NewUser(email, username));

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return await AuthorizeAsync(email, username, "User");
    }

    public async Task<SmokePlayer> RegisterBotAsync()
    {
        var (email, username) = NewCredentials();
        var client = CreateClient();
        client.DefaultRequestHeaders.Add("X-Api-Key", BotsApiKey);

        var response = await client.PostAsJsonAsync("/api/users/bots", NewUser(email, username));

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return await AuthorizeAsync(email, username, "Bot");
    }

    public async Task<SmokePlayer> LoginAsync(string email, string username)
    {
        var client = CreateClient();
        var response = await client.PostAsJsonAsync("/api/users/login", new { Email = email, Password });
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);

        var session = await response.Content.ReadFromJsonAsync<JsonElement>();
        var token = session.GetProperty("token").GetString()!;
        var userId = Guid.Parse(new JwtSecurityTokenHandler().ReadJwtToken(token).Claims.Single(c => c.Type == "nameid").Value);
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return new SmokePlayer(userId, email, username, session.GetProperty("refreshToken").GetString(), client);
    }

    private async Task<SmokePlayer> AuthorizeAsync(string email, string username, string role)
    {
        using var scope = Host.Services.CreateScope();
        var sender = scope.ServiceProvider.GetRequiredService<ISender>();
        var userId = await sender.Send(new GetUserIdByEmailQuery(email));
        Assert.NotNull(userId);

        var client = CreateClient();
        var token = TestTokens.Mint(userId.Value, role);
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return new SmokePlayer(userId.Value, email, username, null, client);
    }

    public static async Task<JsonElement> PollAsync(HttpClient client, string url, Func<JsonElement, bool> until)
    {
        var deadline = DateTime.UtcNow + PollTimeout;
        var last = "no response";
        while (DateTime.UtcNow < deadline)
        {
            var response = await client.GetAsync(url);
            var body = await response.Content.ReadAsStringAsync();
            last = $"{(int)response.StatusCode} {body}";
            if (response.StatusCode == HttpStatusCode.OK)
            {
                var json = JsonDocument.Parse(body).RootElement;
                if (until(json)) return json;
            }

            await Task.Delay(250);
        }

        throw new TimeoutException($"GET {url} never reached the expected state, last answer: {last}");
    }

    private static (string Email, string Username) NewCredentials()
    {
        var unique = Guid.NewGuid().ToString("N")[..12];
        return ($"smoke-{unique}@smoke.test", $"smoke{unique}");
    }

    private static object NewUser(string email, string username) => new
    {
        Email = email,
        Password,
        Username = username,
        Name = "Smoke",
        Surname = "Player",
        Birthday = "2000-01-01"
    };
}
