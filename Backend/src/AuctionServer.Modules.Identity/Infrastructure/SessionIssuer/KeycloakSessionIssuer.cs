using System.Net;
using System.Net.Http.Json;
using AuctionServer.Modules.Identity.Application.Interfaces;
using AuctionServer.Modules.Identity.Application.Options;
using AuctionServer.Modules.Identity.Application.Tokens;
using AuctionServer.Modules.Identity.Domain.Exceptions;
using AuctionServer.Modules.Identity.Infrastructure.SessionIssuer.Request;
using Microsoft.Extensions.Logging;

namespace AuctionServer.Modules.Identity.Infrastructure.SessionIssuer;

public sealed class KeycloakSessionIssuer(
    HttpClient client, SessionIssuerOptions options, ILogger<KeycloakSessionIssuer> logger) : ISessionIssuer
{
    public async Task<SessionTokensDto> IssueAsync(string email, string password, CancellationToken token)
    {
        var grant = new Dictionary<string, string>
        {
            ["grant_type"] = "password",
            ["client_id"] = options.ClientId,
            ["client_secret"] = options.ClientSecret,
            ["username"] = email,
            ["password"] = password
        };
        using var response = await PostAsync(options.TokenAddress, grant, token);

        if (await IsInvalidGrantAsync(response, token))
            throw new IdentityException.InvalidCredentialsException("Invalid credentials provided");
        return await ReadTokensAsync(response, token);
    }

    public async Task<SessionTokensDto> RenewAsync(string refreshToken, CancellationToken token)
    {
        var grant = new Dictionary<string, string>
        {
            ["grant_type"] = "refresh_token",
            ["client_id"] = options.ClientId,
            ["client_secret"] = options.ClientSecret,
            ["refresh_token"] = refreshToken
        };
        using var response = await PostAsync(options.TokenAddress, grant, token);

        if (await IsInvalidGrantAsync(response, token)) throw new IdentityException.InvalidRefreshTokenException();
        return await ReadTokensAsync(response, token);
    }

    public async Task RevokeAsync(string refreshToken, CancellationToken token)
    {
        var revocation = new Dictionary<string, string>
        {
            ["client_id"] = options.ClientId,
            ["client_secret"] = options.ClientSecret,
            ["token"] = refreshToken,
            ["token_type_hint"] = "refresh_token"
        };
        using var response = await PostAsync(options.RevocationAddress, revocation, token);

        EnsureAccepted(response, options.RevocationAddress);
    }

    private async Task<HttpResponseMessage> PostAsync(
        string address, Dictionary<string, string> form, CancellationToken token)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, address);
        request.Content = new FormUrlEncodedContent(form);
        try
        {
            return await client.SendAsync(request, token);
        }
        catch (Exception exception)
            when (exception is HttpRequestException or TaskCanceledException { InnerException: TimeoutException })
        {
            logger.LogError(exception, "Keycloak did not answer {Method} {Address}", request.Method, request.RequestUri);
            throw new IdentityException.SessionIssuerUnavailableException();
        }
    }

    private static async Task<bool> IsInvalidGrantAsync(HttpResponseMessage response, CancellationToken token)
    {
        if (response.StatusCode is not (HttpStatusCode.BadRequest or HttpStatusCode.Unauthorized)) return false;

        var error = await response.Content.ReadFromJsonAsync<KeycloakTokenError>(token);
        return error?.Error == "invalid_grant";
    }

    private async Task<SessionTokensDto> ReadTokensAsync(HttpResponseMessage response, CancellationToken token)
    {
        EnsureAccepted(response, options.TokenAddress);

        var tokens = await response.Content.ReadFromJsonAsync<KeycloakSessionTokens>(token);
        if (string.IsNullOrEmpty(tokens?.AccessToken))
            throw new InvalidOperationException("Keycloak token response carried no access token");
        return new SessionTokensDto(tokens.AccessToken, tokens.RefreshToken);
    }

    private void EnsureAccepted(HttpResponseMessage response, string address)
    {
        if (response.IsSuccessStatusCode) return;

        logger.LogError("Keycloak refused {Address} with status {StatusCode}", address, (int)response.StatusCode);
        throw new IdentityException.SessionIssuerUnavailableException();
    }
}
