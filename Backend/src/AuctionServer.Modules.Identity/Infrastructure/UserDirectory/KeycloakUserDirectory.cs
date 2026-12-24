using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json.Serialization;
using AuctionServer.Modules.Identity.Application.Interfaces;
using AuctionServer.Modules.Identity.Domain.Exceptions;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Extensions.Logging;

namespace AuctionServer.Modules.Identity.Infrastructure.UserDirectory;

public sealed class KeycloakUserDirectory(
    HttpClient client, UserDirectoryOptions options, ILogger<KeycloakUserDirectory> logger) : IUserDirectory
{
    private const string PublicUserIdAttribute = "publicUserId";

    private string UsersAddress => $"{options.AdminAddress}/users";

    public async Task CreateUserAsync(DirectoryUser user, string password, CancellationToken token)
    {
        var representation = new UserRepresentation(
            Username: user.Email,
            Email: user.Email,
            Enabled: true,
            Attributes: new Dictionary<string, string[]> { [PublicUserIdAttribute] = [user.PublicUserId.ToString()] },
            Groups: [$"/{user.Role}"],
            Credentials: [new CredentialRepresentation(Type: "password", Value: password, Temporary: false)]);

        using var request = new HttpRequestMessage(HttpMethod.Post, UsersAddress);
        request.Content = JsonContent.Create(representation);
        using var response = await SendAuthorizedAsync(request, token);

        if (response.StatusCode == HttpStatusCode.Conflict) throw new IdentityException.EmailAlreadyTakenException();
        response.EnsureSuccessStatusCode();
    }

    public async Task DeleteUserAsync(Guid publicUserId, CancellationToken token)
    {
        var lookupAddress = QueryHelpers.AddQueryString(UsersAddress, "q", $"{PublicUserIdAttribute}:{publicUserId}");
        using var lookup = new HttpRequestMessage(HttpMethod.Get, lookupAddress);
        using var found = await SendAuthorizedAsync(lookup, token);
        found.EnsureSuccessStatusCode();

        var users = await found.Content.ReadFromJsonAsync<List<UserReference>>(token) ?? [];
        foreach (var user in users)
        {
            using var removal = new HttpRequestMessage(HttpMethod.Delete, $"{UsersAddress}/{user.Id}");
            using var removed = await SendAuthorizedAsync(removal, token);
            removed.EnsureSuccessStatusCode();
        }
    }

    private async Task<HttpResponseMessage> SendAuthorizedAsync(HttpRequestMessage request, CancellationToken token)
    {
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", await RequestServiceTokenAsync(token));
        return await SendAsync(request, token);
    }

    private async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken token)
    {
        try
        {
            return await client.SendAsync(request, token);
        }
        catch (Exception exception)
            when (exception is HttpRequestException or TaskCanceledException { InnerException: TimeoutException })
        {
            logger.LogError(exception, "Keycloak did not answer {Method} {Address}", request.Method, request.RequestUri);
            throw new IdentityException.UserDirectoryUnavailableException();
        }
    }

    private async Task<string> RequestServiceTokenAsync(CancellationToken token)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, options.TokenAddress);
        request.Content = new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["grant_type"] = "client_credentials",
            ["client_id"] = options.ClientId,
            ["client_secret"] = options.ClientSecret
        });
        using var response = await SendAsync(request, token);
        response.EnsureSuccessStatusCode();

        var grant = await response.Content.ReadFromJsonAsync<ServiceToken>(token);
        return grant?.AccessToken
            ?? throw new InvalidOperationException("Keycloak token response carried no access token");
    }

    private sealed record UserRepresentation(
        string Username,
        string Email,
        bool Enabled,
        Dictionary<string, string[]> Attributes,
        string[] Groups,
        CredentialRepresentation[] Credentials);

    private sealed record CredentialRepresentation(string Type, string Value, bool Temporary);

    private sealed record UserReference(string Id);

    private sealed record ServiceToken([property: JsonPropertyName("access_token")] string AccessToken);
}
