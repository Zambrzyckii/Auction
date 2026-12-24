using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using AuctionServer.Modules.Identity.Application.Interfaces;
using AuctionServer.Modules.Identity.Application.Options;
using AuctionServer.Modules.Identity.Domain.Entities;
using AuctionServer.Modules.Identity.Domain.Exceptions;
using AuctionServer.Modules.Identity.Infrastructure.UserDirectory.Request;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Extensions.Logging;

namespace AuctionServer.Modules.Identity.Infrastructure.UserDirectory;

public sealed class KeycloakUserDirectory(
    HttpClient client, UserDirectoryOptions options, ILogger<KeycloakUserDirectory> logger) : IUserDirectory
{
    private const string PasswordCredentialType = "password";
    private const string BcryptAlgorithm = "bcrypt";
    private const string AttributeSearchParameter = "q";

    private static readonly JsonSerializerOptions SerializerOptions = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull
    };

    private readonly string _usersAddress = $"{options.AdminAddress}/users";

    public async Task CreateUserAsync(User user, string password, CancellationToken token)
    {
        var credential = new KeycloakCredential { Type = PasswordCredentialType, Value = password, Temporary = false };
        await PostUserAsync(user, credential, token);
    }

    public async Task ImportUserAsync(User user, CancellationToken token)
    {
        var hashInformation = BCrypt.Net.BCrypt.InterrogateHash(user.PasswordHash);
        var workFactor = int.Parse(hashInformation.WorkFactor, CultureInfo.InvariantCulture);
        var secretData = new KeycloakSecretData { Value = user.PasswordHash };
        var credentialData = new KeycloakCredentialData { Algorithm = BcryptAlgorithm, HashIterations = workFactor };
        var credential = new KeycloakCredential
        {
            Type = PasswordCredentialType,
            SecretData = JsonSerializer.Serialize(secretData, SerializerOptions),
            CredentialData = JsonSerializer.Serialize(credentialData, SerializerOptions)
        };
        await PostUserAsync(user, credential, token);
    }

    public async Task<bool> UserExistsAsync(Guid publicUserId, CancellationToken token)
    {
        var keycloakUsers = await FindUsersAsync(publicUserId, token);
        return keycloakUsers.Count > 0;
    }

    public async Task DeleteUserAsync(Guid publicUserId, CancellationToken token)
    {
        try
        {
            var keycloakUsers = await FindUsersAsync(publicUserId, token);
            foreach (var keycloakUser in keycloakUsers)
            {
                using var removal = new HttpRequestMessage(HttpMethod.Delete, $"{_usersAddress}/{keycloakUser.Id}");
                using var removed = await SendAuthorizedAsync(removal, token);
                removed.EnsureSuccessStatusCode();
            }
        }
        catch (HttpRequestException exception)
        {
            logger.LogError(exception, "Keycloak refused to delete the account of {PublicUserId}", publicUserId);
            throw;
        }
    }

    private async Task<List<KeycloakUser>> FindUsersAsync(Guid publicUserId, CancellationToken token)
    {
        using var lookup = new HttpRequestMessage(HttpMethod.Get, LookupAddressFor(publicUserId));
        using var found = await SendAuthorizedAsync(lookup, token);
        found.EnsureSuccessStatusCode();

        return await found.Content.ReadFromJsonAsync<List<KeycloakUser>>(token) ?? [];
    }

    private async Task PostUserAsync(User user, KeycloakCredential credential, CancellationToken token)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, _usersAddress);
        request.Content = JsonContent.Create(ToKeycloakUser(user, credential), options: SerializerOptions);
        using var response = await SendAuthorizedAsync(request, token);

        if (response.StatusCode == HttpStatusCode.Conflict) throw new IdentityException.EmailAlreadyTakenException();
        response.EnsureSuccessStatusCode();
    }

    private static KeycloakUser ToKeycloakUser(User user, KeycloakCredential credential)
    {
        var publicUserId = user.PublicUserId.ToString();
        var roleGroup = $"/{user.UserRoles}";
        var attributes = new KeycloakUserAttributes { PublicUserId = [publicUserId] };

        return new KeycloakUser
        {
            Username = user.Email,
            Email = user.Email,
            Enabled = true,
            Attributes = attributes,
            Groups = [roleGroup],
            Credentials = [credential]
        };
    }

    private string LookupAddressFor(Guid publicUserId)
    {
        var attributeFilter = $"{KeycloakUserAttributes.PublicUserIdName}:{publicUserId}";
        return QueryHelpers.AddQueryString(_usersAddress, AttributeSearchParameter, attributeFilter);
    }

    private async Task<HttpResponseMessage> SendAuthorizedAsync(HttpRequestMessage request, CancellationToken token)
    {
        var serviceToken = await RequestServiceTokenAsync(token);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", serviceToken);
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
        var credentials = new Dictionary<string, string>
        {
            ["grant_type"] = "client_credentials",
            ["client_id"] = options.ClientId,
            ["client_secret"] = options.ClientSecret
        };
        using var request = new HttpRequestMessage(HttpMethod.Post, options.TokenAddress);
        request.Content = new FormUrlEncodedContent(credentials);
        using var response = await SendAsync(request, token);
        response.EnsureSuccessStatusCode();

        var serviceToken = await response.Content.ReadFromJsonAsync<KeycloakServiceToken>(token);
        if (string.IsNullOrEmpty(serviceToken?.AccessToken))
            throw new InvalidOperationException("Keycloak token response carried no access token");
        return serviceToken.AccessToken;
    }
}
