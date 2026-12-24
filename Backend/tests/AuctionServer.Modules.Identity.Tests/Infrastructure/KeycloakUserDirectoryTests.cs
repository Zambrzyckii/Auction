using System.Net;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using AuctionServer.Modules.Identity.Application.Options;
using AuctionServer.Modules.Identity.Domain.Entities;
using AuctionServer.Modules.Identity.Domain.Exceptions;
using AuctionServer.Modules.Identity.Infrastructure.UserDirectory;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Extensions.Logging.Abstractions;

namespace AuctionServer.Modules.Identity.Tests.Infrastructure;

public class KeycloakUserDirectoryTests
{
    private const string AdminAddress = "http://keycloak.test/auth/admin/realms/auctionserver";
    private const string TokenAddress = "http://keycloak.test/auth/realms/auctionserver/protocol/openid-connect/token";
    private const string Password = "Password123!";
    private const string ServiceTokenJson = """{"access_token":"service-token"}""";

    private static readonly User Player = CreateUser(Role.User);

    private static User CreateUser(Role role, string passwordHash = "stored-hash")
    {
        var user = new User("player@test.com", passwordHash, "player", "Jan", "Kowalski", new DateOnly(2000, 1, 1));
        user.ChangeRole(role);
        return user;
    }

    private static KeycloakUserDirectory CreateDirectory(FakeKeycloakHandler handler, TimeSpan? timeout = null)
    {
        var options = new UserDirectoryOptions(
            Enabled: true,
            AdminAddress: AdminAddress,
            TokenAddress: TokenAddress,
            ClientId: "api-service",
            ClientSecret: "api-client-secret");
        var client = new HttpClient(handler);
        if (timeout is not null) client.Timeout = timeout.Value;
        return new KeycloakUserDirectory(client, options, NullLogger<KeycloakUserDirectory>.Instance);
    }

    [Fact]
    public async Task CreateUserAsync_WhenCalled_ShouldRequestAServiceTokenWithClientCredentials()
    {
        var handler = new FakeKeycloakHandler();
        handler.Enqueue(HttpStatusCode.OK, ServiceTokenJson);
        handler.Enqueue(HttpStatusCode.Created);

        await CreateDirectory(handler).CreateUserAsync(Player, Password, CancellationToken.None);

        var tokenRequest = handler.Recorded[0];
        var form = QueryHelpers.ParseQuery(tokenRequest.Body);
        Assert.Equal(HttpMethod.Post, tokenRequest.Method);
        Assert.Equal(TokenAddress, tokenRequest.Address.ToString());
        Assert.Equal("client_credentials", form["grant_type"].ToString());
        Assert.Equal("api-service", form["client_id"].ToString());
        Assert.Equal("api-client-secret", form["client_secret"].ToString());
    }

    [Theory]
    [InlineData(Role.User, "/User")]
    [InlineData(Role.Bot, "/Bot")]
    [InlineData(Role.Admin, "/Admin")]
    public async Task CreateUserAsync_WhenCalled_ShouldPostTheUserWithItsRoleGroupAndPassword(Role role, string group)
    {
        var user = CreateUser(role);
        var handler = new FakeKeycloakHandler();
        handler.Enqueue(HttpStatusCode.OK, ServiceTokenJson);
        handler.Enqueue(HttpStatusCode.Created);

        await CreateDirectory(handler).CreateUserAsync(user, Password, CancellationToken.None);

        var creation = handler.Recorded[1];
        var body = JsonDocument.Parse(creation.Body).RootElement;
        var credential = Assert.Single(body.GetProperty("credentials").EnumerateArray());
        Assert.Equal(HttpMethod.Post, creation.Method);
        Assert.Equal($"{AdminAddress}/users", creation.Address.ToString());
        Assert.Equal(new AuthenticationHeaderValue("Bearer", "service-token"), creation.Authorization);
        Assert.Equal(user.Email, body.GetProperty("username").GetString());
        Assert.Equal(user.Email, body.GetProperty("email").GetString());
        Assert.True(body.GetProperty("enabled").GetBoolean());
        Assert.Equal(user.PublicUserId.ToString(),
            Assert.Single(body.GetProperty("attributes").GetProperty("publicUserId").EnumerateArray()).GetString());
        Assert.Equal(group, Assert.Single(body.GetProperty("groups").EnumerateArray()).GetString());
        Assert.Equal("password", credential.GetProperty("type").GetString());
        Assert.Equal(Password, credential.GetProperty("value").GetString());
        Assert.False(credential.GetProperty("temporary").GetBoolean());
        Assert.False(credential.TryGetProperty("secretData", out _));
        Assert.False(body.TryGetProperty("id", out _));
    }

    [Theory]
    [InlineData(5)]
    [InlineData(10)]
    public async Task ImportUserAsync_WhenCalled_ShouldPostTheStoredHashAsABcryptCredential(int workFactor)
    {
        var passwordHash = BCrypt.Net.BCrypt.HashPassword(Password, workFactor);
        var user = CreateUser(Role.User, passwordHash);
        var handler = new FakeKeycloakHandler();
        handler.Enqueue(HttpStatusCode.OK, ServiceTokenJson);
        handler.Enqueue(HttpStatusCode.Created);

        await CreateDirectory(handler).ImportUserAsync(user, CancellationToken.None);

        var body = JsonDocument.Parse(handler.Recorded[1].Body).RootElement;
        var credential = Assert.Single(body.GetProperty("credentials").EnumerateArray());
        var secretData = JsonDocument.Parse(credential.GetProperty("secretData").GetString()!).RootElement;
        var credentialData = JsonDocument.Parse(credential.GetProperty("credentialData").GetString()!).RootElement;
        Assert.Equal($"{AdminAddress}/users", handler.Recorded[1].Address.ToString());
        Assert.Equal(user.PublicUserId.ToString(),
            Assert.Single(body.GetProperty("attributes").GetProperty("publicUserId").EnumerateArray()).GetString());
        Assert.Equal("password", credential.GetProperty("type").GetString());
        Assert.False(credential.TryGetProperty("value", out _));
        Assert.Equal(passwordHash, secretData.GetProperty("value").GetString());
        Assert.Equal("bcrypt", credentialData.GetProperty("algorithm").GetString());
        Assert.Equal(workFactor, credentialData.GetProperty("hashIterations").GetInt32());
    }

    [Fact]
    public async Task ImportUserAsync_WhenDirectoryAnswersConflict_ShouldThrowEmailAlreadyTaken()
    {
        var user = CreateUser(Role.User, BCrypt.Net.BCrypt.HashPassword(Password, workFactor: 4));
        var handler = new FakeKeycloakHandler();
        handler.Enqueue(HttpStatusCode.OK, ServiceTokenJson);
        handler.Enqueue(HttpStatusCode.Conflict);

        await Assert.ThrowsAsync<IdentityException.EmailAlreadyTakenException>(() =>
            CreateDirectory(handler).ImportUserAsync(user, CancellationToken.None));
    }

    [Fact]
    public async Task ImportUserAsync_WhenStoredHashIsNotBcrypt_ShouldThrowWithoutCallingKeycloak()
    {
        var handler = new FakeKeycloakHandler();

        await Assert.ThrowsAsync<BCrypt.Net.HashInformationException>(() =>
            CreateDirectory(handler).ImportUserAsync(Player, CancellationToken.None));

        Assert.Empty(handler.Recorded);
    }

    [Fact]
    public async Task CreateUserAsync_WhenDirectoryAnswersConflict_ShouldThrowEmailAlreadyTaken()
    {
        var handler = new FakeKeycloakHandler();
        handler.Enqueue(HttpStatusCode.OK, ServiceTokenJson);
        handler.Enqueue(HttpStatusCode.Conflict, """{"errorMessage":"User exists with same username or email"}""");

        await Assert.ThrowsAsync<IdentityException.EmailAlreadyTakenException>(() =>
            CreateDirectory(handler).CreateUserAsync(Player, Password, CancellationToken.None));
    }

    [Theory]
    [InlineData(HttpStatusCode.Forbidden)]
    [InlineData(HttpStatusCode.InternalServerError)]
    public async Task CreateUserAsync_WhenDirectoryRejectsTheUser_ShouldThrow(HttpStatusCode status)
    {
        var handler = new FakeKeycloakHandler();
        handler.Enqueue(HttpStatusCode.OK, ServiceTokenJson);
        handler.Enqueue(status);

        await Assert.ThrowsAsync<HttpRequestException>(() =>
            CreateDirectory(handler).CreateUserAsync(Player, Password, CancellationToken.None));
    }

    [Fact]
    public async Task CreateUserAsync_WhenServiceTokenIsRefused_ShouldNotSendTheUser()
    {
        var handler = new FakeKeycloakHandler();
        handler.Enqueue(HttpStatusCode.Unauthorized, """{"error":"invalid_client"}""");

        await Assert.ThrowsAsync<HttpRequestException>(() =>
            CreateDirectory(handler).CreateUserAsync(Player, Password, CancellationToken.None));

        Assert.Single(handler.Recorded);
    }

    [Fact]
    public async Task CreateUserAsync_WhenTokenResponseHasNoAccessToken_ShouldThrow()
    {
        var handler = new FakeKeycloakHandler();
        handler.Enqueue(HttpStatusCode.OK, "{}");

        await Assert.ThrowsAsync<InvalidOperationException>(() =>
            CreateDirectory(handler).CreateUserAsync(Player, Password, CancellationToken.None));

        Assert.Single(handler.Recorded);
    }

    [Theory]
    [InlineData("""[{"id":"keycloak-id-1","username":"player@test.com"}]""", true)]
    [InlineData("[]", false)]
    public async Task UserExistsAsync_WhenCalled_ShouldLookTheUserUpByPublicUserId(string lookupJson, bool expected)
    {
        var handler = new FakeKeycloakHandler();
        handler.Enqueue(HttpStatusCode.OK, ServiceTokenJson);
        handler.Enqueue(HttpStatusCode.OK, lookupJson);

        var exists = await CreateDirectory(handler).UserExistsAsync(Player.PublicUserId, CancellationToken.None);

        var lookup = handler.Recorded[1];
        Assert.Equal(expected, exists);
        Assert.Equal(2, handler.Recorded.Count);
        Assert.Equal(HttpMethod.Get, lookup.Method);
        Assert.Equal($"publicUserId:{Player.PublicUserId}", QueryHelpers.ParseQuery(lookup.Address.Query)["q"].ToString());
    }

    [Fact]
    public async Task UserExistsAsync_WhenLookupFails_ShouldThrow()
    {
        var handler = new FakeKeycloakHandler();
        handler.Enqueue(HttpStatusCode.OK, ServiceTokenJson);
        handler.Enqueue(HttpStatusCode.Forbidden);

        await Assert.ThrowsAsync<HttpRequestException>(() =>
            CreateDirectory(handler).UserExistsAsync(Player.PublicUserId, CancellationToken.None));
    }

    [Fact]
    public async Task DeleteUserAsync_WhenUserExists_ShouldFindItByPublicUserIdAndDeleteItById()
    {
        var handler = new FakeKeycloakHandler();
        handler.Enqueue(HttpStatusCode.OK, ServiceTokenJson);
        handler.Enqueue(HttpStatusCode.OK, """[{"id":"keycloak-id-1","username":"player@test.com"}]""");
        handler.Enqueue(HttpStatusCode.OK, ServiceTokenJson);
        handler.Enqueue(HttpStatusCode.NoContent);

        await CreateDirectory(handler).DeleteUserAsync(Player.PublicUserId, CancellationToken.None);

        var lookup = handler.Recorded[1];
        var removal = handler.Recorded[3];
        Assert.Equal(HttpMethod.Get, lookup.Method);
        Assert.Equal($"{AdminAddress}/users", lookup.Address.GetLeftPart(UriPartial.Path));
        Assert.Equal($"publicUserId:{Player.PublicUserId}", QueryHelpers.ParseQuery(lookup.Address.Query)["q"].ToString());
        Assert.Equal(HttpMethod.Delete, removal.Method);
        Assert.Equal($"{AdminAddress}/users/keycloak-id-1", removal.Address.ToString());
        Assert.Equal(new AuthenticationHeaderValue("Bearer", "service-token"), removal.Authorization);
    }

    [Fact]
    public async Task DeleteUserAsync_WhenUserIsUnknown_ShouldDeleteNothing()
    {
        var handler = new FakeKeycloakHandler();
        handler.Enqueue(HttpStatusCode.OK, ServiceTokenJson);
        handler.Enqueue(HttpStatusCode.OK, "[]");

        await CreateDirectory(handler).DeleteUserAsync(Guid.NewGuid(), CancellationToken.None);

        Assert.Equal(2, handler.Recorded.Count);
    }

    [Fact]
    public async Task DeleteUserAsync_WhenLookupFails_ShouldThrow()
    {
        var handler = new FakeKeycloakHandler();
        handler.Enqueue(HttpStatusCode.OK, ServiceTokenJson);
        handler.Enqueue(HttpStatusCode.InternalServerError);

        await Assert.ThrowsAsync<HttpRequestException>(() =>
            CreateDirectory(handler).DeleteUserAsync(Player.PublicUserId, CancellationToken.None));
    }

    [Fact]
    public async Task CreateUserAsync_WhenKeycloakIsUnreachable_ShouldThrowUserDirectoryUnavailable()
    {
        var handler = new FakeKeycloakHandler();
        handler.EnqueueFailure(new HttpRequestException("Connection refused"));

        await Assert.ThrowsAsync<IdentityException.UserDirectoryUnavailableException>(() =>
            CreateDirectory(handler).CreateUserAsync(Player, Password, CancellationToken.None));
    }

    [Fact]
    public async Task CreateUserAsync_WhenKeycloakDropsAfterTheServiceToken_ShouldThrowUserDirectoryUnavailable()
    {
        var handler = new FakeKeycloakHandler();
        handler.Enqueue(HttpStatusCode.OK, ServiceTokenJson);
        handler.EnqueueFailure(new HttpRequestException("Connection reset"));

        await Assert.ThrowsAsync<IdentityException.UserDirectoryUnavailableException>(() =>
            CreateDirectory(handler).CreateUserAsync(Player, Password, CancellationToken.None));
    }

    [Fact]
    public async Task CreateUserAsync_WhenKeycloakDoesNotAnswerInTime_ShouldThrowUserDirectoryUnavailable()
    {
        var handler = new FakeKeycloakHandler();
        handler.EnqueueNoAnswer();
        var directory = CreateDirectory(handler, timeout: TimeSpan.FromMilliseconds(50));

        await Assert.ThrowsAsync<IdentityException.UserDirectoryUnavailableException>(() =>
            directory.CreateUserAsync(Player, Password, CancellationToken.None));
    }

    [Fact]
    public async Task CreateUserAsync_WhenCallerCancels_ShouldNotReportTheDirectoryAsUnavailable()
    {
        var handler = new FakeKeycloakHandler();
        handler.EnqueueNoAnswer();
        using var caller = new CancellationTokenSource(TimeSpan.FromMilliseconds(50));

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() =>
            CreateDirectory(handler).CreateUserAsync(Player, Password, caller.Token));
    }

    [Fact]
    public async Task DeleteUserAsync_WhenKeycloakIsUnreachable_ShouldThrowUserDirectoryUnavailable()
    {
        var handler = new FakeKeycloakHandler();
        handler.EnqueueFailure(new HttpRequestException("Connection refused"));

        await Assert.ThrowsAsync<IdentityException.UserDirectoryUnavailableException>(() =>
            CreateDirectory(handler).DeleteUserAsync(Player.PublicUserId, CancellationToken.None));
    }

    private sealed record RecordedRequest(HttpMethod Method, Uri Address, AuthenticationHeaderValue? Authorization, string Body);

    private sealed class FakeKeycloakHandler : HttpMessageHandler
    {
        private readonly Queue<Func<CancellationToken, Task<HttpResponseMessage>>> _responses = new();

        public List<RecordedRequest> Recorded { get; } = [];

        public void Enqueue(HttpStatusCode status, string json = "") =>
            _responses.Enqueue(_ => Task.FromResult(Answer(status, json)));

        public void EnqueueFailure(Exception failure) =>
            _responses.Enqueue(_ => Task.FromException<HttpResponseMessage>(failure));

        public void EnqueueNoAnswer() => _responses.Enqueue(NeverAnswerAsync);

        private static HttpResponseMessage Answer(HttpStatusCode status, string json) =>
            new(status) { Content = new StringContent(json, Encoding.UTF8, "application/json") };

        private static async Task<HttpResponseMessage> NeverAnswerAsync(CancellationToken cancellationToken)
        {
            await Task.Delay(Timeout.InfiniteTimeSpan, cancellationToken);
            return Answer(HttpStatusCode.OK, string.Empty);
        }

        protected override async Task<HttpResponseMessage> SendAsync(
            HttpRequestMessage request, CancellationToken cancellationToken)
        {
            var body = request.Content is null
                ? string.Empty
                : await request.Content.ReadAsStringAsync(cancellationToken);
            Recorded.Add(new RecordedRequest(request.Method, request.RequestUri!, request.Headers.Authorization, body));

            return await _responses.Dequeue()(cancellationToken);
        }
    }
}
