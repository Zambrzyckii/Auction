using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using AuctionServer.Api.Infrastructure.Push;
using AuctionServer.Modules.Identity.Application.Interfaces;
using AuctionServer.Modules.Identity.Domain.Entities;
using AuctionServer.Modules.Identity.Domain.Exceptions;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.IdentityModel.JsonWebTokens;

namespace AuctionServer.Api.Tests.IntegrationTests.Keycloak;

[Collection(KeycloakCollection.Name)]
public sealed class KeycloakHostTests(KeycloakFixture fixture)
{
    private const string Password = "Password1!";
    private static readonly TimeSpan ReadTimeout = TimeSpan.FromSeconds(5);

    private WebApplicationFactory<Program> CreateFactory() =>
        new WebApplicationFactory<Program>().WithWebHostBuilder(host =>
        {
            host.UseEnvironment("Production");
            host.UseSetting("ConnectionStrings:DefaultConnection",
                "Host=127.0.0.1;Port=1;Database=none;Username=none;Password=none");
            host.UseSetting("Oidc:Enabled", "true");
            host.UseSetting("Oidc:Authority", fixture.PublicIssuer);
            host.UseSetting("Oidc:MetadataAddress", new Uri(
                fixture.BaseAddress, $"realms/{KeycloakFixture.Realm}/.well-known/openid-configuration").ToString());
            host.UseSetting("Oidc:AdminAddress", new Uri(
                fixture.BaseAddress, $"admin/realms/{KeycloakFixture.Realm}").ToString());
            host.UseSetting("Oidc:TokenAddress", new Uri(
                fixture.BaseAddress, $"realms/{KeycloakFixture.Realm}/protocol/openid-connect/token").ToString());
            host.UseSetting("Oidc:AdminClientId", "api-service");
            host.UseSetting("Oidc:AdminClientSecret", KeycloakFixture.ApiClientSecret);
            host.UseSetting("Oidc:RevocationAddress", new Uri(
                fixture.BaseAddress, $"realms/{KeycloakFixture.Realm}/protocol/openid-connect/revoke").ToString());
            host.UseSetting("Oidc:LoginClientId", "game-login");
            host.UseSetting("Oidc:LoginClientSecret", KeycloakFixture.LoginClientSecret);
        });

    private async Task<(Guid PublicUserId, string Email)> CreateUserAsync(string role)
    {
        var publicUserId = Guid.NewGuid();
        var email = $"host-{publicUserId:N}@players.test";
        await fixture.CreateUserAsync(publicUserId, email, role, new { type = "password", value = Password, temporary = false });
        return (publicUserId, email);
    }

    private static string NewEmail() => $"directory-{Guid.NewGuid():N}@players.test";

    private static User NewUser(Role role, string email, string passwordHash = "unused-hash")
    {
        var user = new User(email, passwordHash, $"player-{Guid.NewGuid():N}", "Jan", "Kowalski", new DateOnly(2000, 1, 1));
        user.ChangeRole(role);
        return user;
    }

    private static string AccessToken(JsonElement response) => response.GetProperty("access_token").GetString()!;

    private static async Task<JsonElement> LoginAsync(HttpClient client, string email, string password)
    {
        using var response = await client.PostAsJsonAsync("/api/users/login", new { email, password });
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    private static Task<HttpResponseMessage> RefreshAsync(HttpClient client, string refreshToken) =>
        client.PostAsJsonAsync("/api/users/refresh", new { refreshToken });

    private static Task<HttpResponseMessage> LogoutAsync(HttpClient client, string refreshToken) =>
        client.PostAsJsonAsync("/api/users/logout", new { refreshToken });

    private static async Task<HttpResponseMessage> OpenStreamAsync(HttpClient client, string token)
    {
        var request = new HttpRequestMessage(HttpMethod.Get, "/api/push");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return await client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead);
    }

    private static async Task<bool> ReceivesAsync(HttpResponseMessage response, string topic)
    {
        using var timeout = new CancellationTokenSource(ReadTimeout);
        using var reader = new StreamReader(await response.Content.ReadAsStreamAsync());
        try
        {
            while (await reader.ReadLineAsync(timeout.Token) is { } line)
                if (line.StartsWith("event:") && line[6..].Trim() == topic) return true;
            return false;
        }
        catch (OperationCanceledException)
        {
            return false;
        }
    }

    [Fact]
    public async Task BotToken_WhenIssuedByKeycloak_ShouldOpenThatUsersStream()
    {
        var (publicUserId, email) = await CreateUserAsync("Bot");
        var token = AccessToken(await fixture.RequestBotTokenAsync(email, Password));
        await using var factory = CreateFactory();
        using var client = factory.CreateClient();

        using var response = await OpenStreamAsync(client, token);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        factory.Services.GetRequiredService<PushConnections>()
            .SendToUser(publicUserId, PushMessage.Of(PushTopics.WalletChanged));
        Assert.True(await ReceivesAsync(response, PushTopics.WalletChanged));
    }

    [Fact]
    public async Task PlayerToken_WhenIssuedByKeycloak_ShouldOpenThatUsersStream()
    {
        var (publicUserId, email) = await CreateUserAsync("User");
        var token = AccessToken(await fixture.RequestPlayerTokenAsync(email, Password));
        await using var factory = CreateFactory();
        using var client = factory.CreateClient();

        using var response = await OpenStreamAsync(client, token);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        factory.Services.GetRequiredService<PushConnections>()
            .SendToUser(publicUserId, PushMessage.Of(PushTopics.WalletChanged));
        Assert.True(await ReceivesAsync(response, PushTopics.WalletChanged));
    }

    [Fact]
    public async Task KeycloakToken_WhenSignatureIsTampered_ShouldAnswer401()
    {
        var (_, email) = await CreateUserAsync("Bot");
        var token = AccessToken(await fixture.RequestBotTokenAsync(email, Password));
        var signature = token.LastIndexOf('.') + 1;
        var tampered = token[..signature] + (token[signature] == 'A' ? 'B' : 'A') + token[(signature + 1)..];
        await using var factory = CreateFactory();
        using var client = factory.CreateClient();

        using var response = await OpenStreamAsync(client, tampered);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Theory]
    [InlineData(Role.User)]
    [InlineData(Role.Bot)]
    [InlineData(Role.Admin)]
    public async Task UserDirectory_WhenUserIsCreated_ShouldIssueTheGameClaimsForThatUser(Role role)
    {
        var user = NewUser(role, NewEmail());
        await using var factory = CreateFactory();
        var directory = factory.Services.GetRequiredService<IUserDirectory>();

        await directory.CreateUserAsync(user, Password, CancellationToken.None);

        var token = new JsonWebToken(AccessToken(await fixture.RequestBotTokenAsync(user.Email, Password)));
        Assert.Equal(user.PublicUserId.ToString(), token.GetPayloadValue<string>("nameid"));
        Assert.Equal(user.Email, token.GetPayloadValue<string>("unique_name"));
        Assert.Equal(role.ToString(), token.GetPayloadValue<string>("role"));
    }

    [Theory]
    [InlineData(6)]
    [InlineData(11)]
    public async Task UserDirectory_WhenUserIsImportedWithItsHash_ShouldAcceptOnlyTheOldPassword(int workFactor)
    {
        var passwordHash = BCrypt.Net.BCrypt.HashPassword(Password, workFactor);
        var user = NewUser(Role.User, NewEmail(), passwordHash);
        await using var factory = CreateFactory();
        var directory = factory.Services.GetRequiredService<IUserDirectory>();

        await directory.ImportUserAsync(user, CancellationToken.None);

        using var wrongPassword = await fixture.PostBotTokenAsync(user.Email, $"Wrong{Password}");
        var first = new JsonWebToken(AccessToken(await fixture.RequestBotTokenAsync(user.Email, Password)));
        var second = new JsonWebToken(AccessToken(await fixture.RequestBotTokenAsync(user.Email, Password)));
        Assert.False(wrongPassword.IsSuccessStatusCode);
        Assert.Equal(user.PublicUserId.ToString(), first.GetPayloadValue<string>("nameid"));
        Assert.Equal(user.PublicUserId.ToString(), second.GetPayloadValue<string>("nameid"));
        Assert.Equal(nameof(Role.User), second.GetPayloadValue<string>("role"));
    }

    [Fact]
    public async Task UserDirectory_WhenAskedWhetherAUserExists_ShouldAnswerForThatPublicUserIdOnly()
    {
        var stored = NewUser(Role.User, NewEmail());
        var unknown = NewUser(Role.User, NewEmail());
        await using var factory = CreateFactory();
        var directory = factory.Services.GetRequiredService<IUserDirectory>();
        await directory.CreateUserAsync(stored, Password, CancellationToken.None);

        Assert.True(await directory.UserExistsAsync(stored.PublicUserId, CancellationToken.None));
        Assert.False(await directory.UserExistsAsync(unknown.PublicUserId, CancellationToken.None));
    }

    [Fact]
    public async Task UserDirectory_WhenEmailIsTaken_ShouldThrowEmailAlreadyTaken()
    {
        var user = NewUser(Role.User, NewEmail());
        var sameEmail = NewUser(Role.User, user.Email);
        await using var factory = CreateFactory();
        var directory = factory.Services.GetRequiredService<IUserDirectory>();
        await directory.CreateUserAsync(user, Password, CancellationToken.None);

        await Assert.ThrowsAsync<IdentityException.EmailAlreadyTakenException>(() =>
            directory.CreateUserAsync(sameEmail, Password, CancellationToken.None));
    }

    [Fact]
    public async Task UserDirectory_WhenUserIsDeleted_ShouldRejectOnlyThatUsersLogin()
    {
        var removed = NewUser(Role.Bot, NewEmail());
        var kept = NewUser(Role.Bot, NewEmail());
        await using var factory = CreateFactory();
        var directory = factory.Services.GetRequiredService<IUserDirectory>();
        await directory.CreateUserAsync(removed, Password, CancellationToken.None);
        await directory.CreateUserAsync(kept, Password, CancellationToken.None);

        await directory.DeleteUserAsync(removed.PublicUserId, CancellationToken.None);

        using var removedLogin = await fixture.PostBotTokenAsync(removed.Email, Password);
        using var keptLogin = await fixture.PostBotTokenAsync(kept.Email, Password);
        Assert.False(removedLogin.IsSuccessStatusCode);
        Assert.Equal(HttpStatusCode.OK, keptLogin.StatusCode);
    }

    [Fact]
    public async Task Login_WhenCredentialsAreValid_ShouldReturnATokenTheApiAccepts()
    {
        var (publicUserId, email) = await CreateUserAsync("User");
        await using var factory = CreateFactory();
        using var client = factory.CreateClient();

        var session = await LoginAsync(client, email, Password);

        var accessToken = session.GetProperty("token").GetString()!;
        var token = new JsonWebToken(accessToken);
        using var stream = await OpenStreamAsync(client, accessToken);
        Assert.Equal(fixture.PublicIssuer, token.Issuer);
        Assert.Equal(publicUserId.ToString(), token.GetPayloadValue<string>("nameid"));
        Assert.Equal(email, token.GetPayloadValue<string>("unique_name"));
        Assert.False(string.IsNullOrEmpty(session.GetProperty("refreshToken").GetString()));
        Assert.Equal(HttpStatusCode.OK, stream.StatusCode);
    }

    [Fact]
    public async Task Login_WhenPasswordIsWrong_ShouldAnswer400()
    {
        var (_, email) = await CreateUserAsync("User");
        await using var factory = CreateFactory();
        using var client = factory.CreateClient();

        using var response = await client.PostAsJsonAsync(
            "/api/users/login", new { email, password = $"Wrong{Password}" });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Refresh_WhenTokenIsUsedTwice_ShouldRotateOnceAndThenAnswer400()
    {
        var (_, email) = await CreateUserAsync("User");
        await using var factory = CreateFactory();
        using var client = factory.CreateClient();
        var session = await LoginAsync(client, email, Password);
        var refreshToken = session.GetProperty("refreshToken").GetString()!;

        using var rotated = await RefreshAsync(client, refreshToken);
        using var replayed = await RefreshAsync(client, refreshToken);

        Assert.Equal(HttpStatusCode.OK, rotated.StatusCode);
        var renewed = await rotated.Content.ReadFromJsonAsync<JsonElement>();
        Assert.NotEqual(refreshToken, renewed.GetProperty("refreshToken").GetString());
        Assert.False(string.IsNullOrEmpty(renewed.GetProperty("token").GetString()));
        Assert.Equal(HttpStatusCode.BadRequest, replayed.StatusCode);
    }

    [Fact]
    public async Task Refresh_WhenAUsedTokenIsReplayed_ShouldEndTheNewerTokenToo()
    {
        var (_, email) = await CreateUserAsync("User");
        await using var factory = CreateFactory();
        using var client = factory.CreateClient();
        var session = await LoginAsync(client, email, Password);
        var refreshToken = session.GetProperty("refreshToken").GetString()!;
        using var rotated = await RefreshAsync(client, refreshToken);
        var renewed = await rotated.Content.ReadFromJsonAsync<JsonElement>();
        using var replayed = await RefreshAsync(client, refreshToken);

        using var next = await RefreshAsync(client, renewed.GetProperty("refreshToken").GetString()!);

        Assert.Equal(HttpStatusCode.BadRequest, replayed.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, next.StatusCode);
    }

    [Fact]
    public async Task Refresh_WhenTokenWasNotIssuedByKeycloak_ShouldAnswer400()
    {
        await using var factory = CreateFactory();
        using var client = factory.CreateClient();

        using var refresh = await RefreshAsync(client, "k3J9xQ2mZ7vT1bN5cR8wL0pD4sF6hG2jK9aE3uY7iO1");

        Assert.Equal(HttpStatusCode.BadRequest, refresh.StatusCode);
    }

    [Fact]
    public async Task Logout_WhenTokenIsValid_ShouldEndThatSession()
    {
        var (_, email) = await CreateUserAsync("User");
        await using var factory = CreateFactory();
        using var client = factory.CreateClient();
        var session = await LoginAsync(client, email, Password);
        var refreshToken = session.GetProperty("refreshToken").GetString()!;

        using var logout = await LogoutAsync(client, refreshToken);
        using var refreshed = await RefreshAsync(client, refreshToken);

        Assert.Equal(HttpStatusCode.OK, logout.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, refreshed.StatusCode);
    }

    [Fact]
    public async Task Logout_WhenTokenIsUnknown_ShouldStillAnswer200()
    {
        await using var factory = CreateFactory();
        using var client = factory.CreateClient();

        using var logout = await LogoutAsync(client, "not-a-refresh-token");

        Assert.Equal(HttpStatusCode.OK, logout.StatusCode);
    }
}
