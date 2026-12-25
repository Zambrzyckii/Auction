using System.Net;
using AuctionServer.Modules.Identity.Application.Options;
using AuctionServer.Modules.Identity.Domain.Exceptions;
using AuctionServer.Modules.Identity.Infrastructure.SessionIssuer;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Extensions.Logging.Abstractions;

namespace AuctionServer.Modules.Identity.Tests.Infrastructure;

public class KeycloakSessionIssuerTests
{
    private const string TokenAddress = "http://keycloak.test/auth/realms/auctionserver/protocol/openid-connect/token";
    private const string RevocationAddress = "http://keycloak.test/auth/realms/auctionserver/protocol/openid-connect/revoke";
    private const string Email = "player@test.com";
    private const string Password = "Password123!";
    private const string TokensJson = """{"access_token":"access-1","refresh_token":"refresh-1","expires_in":900}""";
    private const string InvalidGrantJson = """{"error":"invalid_grant","error_description":"Invalid user credentials"}""";
    private const string InvalidClientJson = """{"error":"invalid_client","error_description":"Invalid client credentials"}""";

    private static KeycloakSessionIssuer CreateIssuer(FakeKeycloakHandler handler, TimeSpan? timeout = null)
    {
        var options = new SessionIssuerOptions(
            Enabled: true,
            TokenAddress: TokenAddress,
            RevocationAddress: RevocationAddress,
            ClientId: "game-login",
            ClientSecret: "login-client-secret");
        var client = new HttpClient(handler);
        if (timeout is not null) client.Timeout = timeout.Value;
        return new KeycloakSessionIssuer(client, options, NullLogger<KeycloakSessionIssuer>.Instance);
    }

    [Fact]
    public async Task IssueAsync_WhenCalled_ShouldPostAPasswordGrantWithTheClientSecret()
    {
        var handler = new FakeKeycloakHandler();
        handler.Enqueue(HttpStatusCode.OK, TokensJson);

        await CreateIssuer(handler).IssueAsync(Email, Password, CancellationToken.None);

        var request = Assert.Single(handler.Recorded);
        var form = QueryHelpers.ParseQuery(request.Body);
        Assert.Equal(HttpMethod.Post, request.Method);
        Assert.Equal(TokenAddress, request.Address.ToString());
        Assert.Equal("password", form["grant_type"].ToString());
        Assert.Equal("game-login", form["client_id"].ToString());
        Assert.Equal("login-client-secret", form["client_secret"].ToString());
        Assert.Equal(Email, form["username"].ToString());
        Assert.Equal(Password, form["password"].ToString());
    }

    [Fact]
    public async Task IssueAsync_WhenKeycloakAnswersWithTokens_ShouldReturnThePair()
    {
        var handler = new FakeKeycloakHandler();
        handler.Enqueue(HttpStatusCode.OK, TokensJson);

        var tokens = await CreateIssuer(handler).IssueAsync(Email, Password, CancellationToken.None);

        Assert.Equal("access-1", tokens.Token);
        Assert.Equal("refresh-1", tokens.RefreshToken);
    }

    [Theory]
    [InlineData(HttpStatusCode.BadRequest)]
    [InlineData(HttpStatusCode.Unauthorized)]
    public async Task IssueAsync_WhenKeycloakReportsAnInvalidGrant_ShouldThrowInvalidCredentials(HttpStatusCode status)
    {
        var handler = new FakeKeycloakHandler();
        handler.Enqueue(status, InvalidGrantJson);

        var thrown = await Assert.ThrowsAsync<IdentityException.InvalidCredentialsException>(async () =>
            await CreateIssuer(handler).IssueAsync(Email, Password, CancellationToken.None));

        Assert.Equal(400, thrown.StatusCode);
        Assert.Equal("Invalid credentials provided", thrown.Message);
    }

    [Theory]
    [InlineData(HttpStatusCode.Unauthorized, InvalidClientJson)]
    [InlineData(HttpStatusCode.BadRequest, """{"error":"unauthorized_client"}""")]
    [InlineData(HttpStatusCode.InternalServerError, "")]
    [InlineData(HttpStatusCode.ServiceUnavailable, "")]
    public async Task IssueAsync_WhenKeycloakRefusesForAnotherReason_ShouldThrowSessionIssuerUnavailable(
        HttpStatusCode status, string json)
    {
        var handler = new FakeKeycloakHandler();
        handler.Enqueue(status, json);

        var thrown = await Assert.ThrowsAsync<IdentityException.SessionIssuerUnavailableException>(async () =>
            await CreateIssuer(handler).IssueAsync(Email, Password, CancellationToken.None));

        Assert.Equal(503, thrown.StatusCode);
    }

    [Fact]
    public async Task IssueAsync_WhenTheResponseCarriesNoAccessToken_ShouldThrow()
    {
        var handler = new FakeKeycloakHandler();
        handler.Enqueue(HttpStatusCode.OK, "{}");

        await Assert.ThrowsAsync<InvalidOperationException>(async () =>
            await CreateIssuer(handler).IssueAsync(Email, Password, CancellationToken.None));
    }

    [Fact]
    public async Task IssueAsync_WhenKeycloakIsUnreachable_ShouldThrowSessionIssuerUnavailable()
    {
        var handler = new FakeKeycloakHandler();
        handler.EnqueueFailure(new HttpRequestException("Connection refused"));

        await Assert.ThrowsAsync<IdentityException.SessionIssuerUnavailableException>(async () =>
            await CreateIssuer(handler).IssueAsync(Email, Password, CancellationToken.None));
    }

    [Fact]
    public async Task IssueAsync_WhenKeycloakDoesNotAnswerInTime_ShouldThrowSessionIssuerUnavailable()
    {
        var handler = new FakeKeycloakHandler();
        handler.EnqueueNoAnswer();
        var issuer = CreateIssuer(handler, timeout: TimeSpan.FromMilliseconds(50));

        await Assert.ThrowsAsync<IdentityException.SessionIssuerUnavailableException>(async () =>
            await issuer.IssueAsync(Email, Password, CancellationToken.None));
    }

    [Fact]
    public async Task IssueAsync_WhenCallerCancels_ShouldNotReportTheIssuerAsUnavailable()
    {
        var handler = new FakeKeycloakHandler();
        handler.EnqueueNoAnswer();
        using var cancellation = new CancellationTokenSource(TimeSpan.FromMilliseconds(50));

        await Assert.ThrowsAnyAsync<OperationCanceledException>(async () =>
            await CreateIssuer(handler).IssueAsync(Email, Password, cancellation.Token));
    }

    [Fact]
    public async Task RenewAsync_WhenCalled_ShouldPostARefreshTokenGrantWithTheClientSecret()
    {
        var handler = new FakeKeycloakHandler();
        handler.Enqueue(HttpStatusCode.OK, TokensJson);

        await CreateIssuer(handler).RenewAsync("presented-refresh", CancellationToken.None);

        var request = Assert.Single(handler.Recorded);
        var form = QueryHelpers.ParseQuery(request.Body);
        Assert.Equal(HttpMethod.Post, request.Method);
        Assert.Equal(TokenAddress, request.Address.ToString());
        Assert.Equal("refresh_token", form["grant_type"].ToString());
        Assert.Equal("game-login", form["client_id"].ToString());
        Assert.Equal("login-client-secret", form["client_secret"].ToString());
        Assert.Equal("presented-refresh", form["refresh_token"].ToString());
    }

    [Fact]
    public async Task RenewAsync_WhenKeycloakAnswersWithTokens_ShouldReturnTheNewPair()
    {
        var handler = new FakeKeycloakHandler();
        handler.Enqueue(HttpStatusCode.OK, TokensJson);

        var tokens = await CreateIssuer(handler).RenewAsync("presented-refresh", CancellationToken.None);

        Assert.Equal("access-1", tokens.Token);
        Assert.Equal("refresh-1", tokens.RefreshToken);
    }

    [Theory]
    [InlineData(HttpStatusCode.BadRequest)]
    [InlineData(HttpStatusCode.Unauthorized)]
    public async Task RenewAsync_WhenKeycloakReportsAnInvalidGrant_ShouldThrowInvalidRefreshToken(HttpStatusCode status)
    {
        var handler = new FakeKeycloakHandler();
        handler.Enqueue(status, InvalidGrantJson);

        var thrown = await Assert.ThrowsAsync<IdentityException.InvalidRefreshTokenException>(async () =>
            await CreateIssuer(handler).RenewAsync("presented-refresh", CancellationToken.None));

        Assert.Equal(400, thrown.StatusCode);
    }

    [Theory]
    [InlineData(HttpStatusCode.Unauthorized, InvalidClientJson)]
    [InlineData(HttpStatusCode.InternalServerError, "")]
    public async Task RenewAsync_WhenKeycloakRefusesForAnotherReason_ShouldThrowSessionIssuerUnavailable(
        HttpStatusCode status, string json)
    {
        var handler = new FakeKeycloakHandler();
        handler.Enqueue(status, json);

        var thrown = await Assert.ThrowsAsync<IdentityException.SessionIssuerUnavailableException>(async () =>
            await CreateIssuer(handler).RenewAsync("presented-refresh", CancellationToken.None));

        Assert.Equal(503, thrown.StatusCode);
    }

    [Fact]
    public async Task RenewAsync_WhenKeycloakIsUnreachable_ShouldThrowSessionIssuerUnavailable()
    {
        var handler = new FakeKeycloakHandler();
        handler.EnqueueFailure(new HttpRequestException("Connection refused"));

        await Assert.ThrowsAsync<IdentityException.SessionIssuerUnavailableException>(async () =>
            await CreateIssuer(handler).RenewAsync("presented-refresh", CancellationToken.None));
    }

    [Fact]
    public async Task RevokeAsync_WhenCalled_ShouldPostTheRefreshTokenToTheRevocationAddress()
    {
        var handler = new FakeKeycloakHandler();
        handler.Enqueue(HttpStatusCode.OK);

        await CreateIssuer(handler).RevokeAsync("presented-refresh", CancellationToken.None);

        var request = Assert.Single(handler.Recorded);
        var form = QueryHelpers.ParseQuery(request.Body);
        Assert.Equal(HttpMethod.Post, request.Method);
        Assert.Equal(RevocationAddress, request.Address.ToString());
        Assert.Equal("game-login", form["client_id"].ToString());
        Assert.Equal("login-client-secret", form["client_secret"].ToString());
        Assert.Equal("presented-refresh", form["token"].ToString());
        Assert.Equal("refresh_token", form["token_type_hint"].ToString());
    }

    [Theory]
    [InlineData(HttpStatusCode.Unauthorized)]
    [InlineData(HttpStatusCode.InternalServerError)]
    public async Task RevokeAsync_WhenKeycloakRefuses_ShouldThrowSessionIssuerUnavailable(HttpStatusCode status)
    {
        var handler = new FakeKeycloakHandler();
        handler.Enqueue(status, InvalidClientJson);

        var thrown = await Assert.ThrowsAsync<IdentityException.SessionIssuerUnavailableException>(async () =>
            await CreateIssuer(handler).RevokeAsync("presented-refresh", CancellationToken.None));

        Assert.Equal(503, thrown.StatusCode);
    }

    [Fact]
    public async Task RevokeAsync_WhenKeycloakIsUnreachable_ShouldThrowSessionIssuerUnavailable()
    {
        var handler = new FakeKeycloakHandler();
        handler.EnqueueFailure(new HttpRequestException("Connection refused"));

        await Assert.ThrowsAsync<IdentityException.SessionIssuerUnavailableException>(async () =>
            await CreateIssuer(handler).RevokeAsync("presented-refresh", CancellationToken.None));
    }
}
