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

    private static User CreateUser(Role role)
    {
        var user = new User("player@test.com", "stored-hash", "player", "Jan", "Kowalski", new DateOnly(2000, 1, 1));
        user.ChangeRole(role);
        return user;
    }

    private static KeycloakUserDirectory CreateDirectory(FakeKeycloakHandler handler)
    {
        var options = new UserDirectoryOptions(
            Enabled: true,
            AdminAddress: AdminAddress,
            TokenAddress: TokenAddress,
            ClientId: "api-service",
            ClientSecret: "api-client-secret");
        return new KeycloakUserDirectory(new HttpClient(handler), options, NullLogger<KeycloakUserDirectory>.Instance);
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

    private sealed record RecordedRequest(HttpMethod Method, Uri Address, AuthenticationHeaderValue? Authorization, string Body);

    private sealed class FakeKeycloakHandler : HttpMessageHandler
    {
        private readonly Queue<(HttpStatusCode Status, string Json)> _responses = new();

        public List<RecordedRequest> Recorded { get; } = [];

        public void Enqueue(HttpStatusCode status, string json = "") => _responses.Enqueue((status, json));

        protected override async Task<HttpResponseMessage> SendAsync(
            HttpRequestMessage request, CancellationToken cancellationToken)
        {
            var body = request.Content is null
                ? string.Empty
                : await request.Content.ReadAsStringAsync(cancellationToken);
            Recorded.Add(new RecordedRequest(request.Method, request.RequestUri!, request.Headers.Authorization, body));

            var (status, json) = _responses.Dequeue();
            return new HttpResponseMessage(status)
            {
                Content = new StringContent(json, Encoding.UTF8, "application/json")
            };
        }
    }
}
