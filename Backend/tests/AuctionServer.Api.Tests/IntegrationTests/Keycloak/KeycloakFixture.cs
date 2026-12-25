using System.Buffers.Text;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Web;
using AuctionServer.Api.Tests.IntegrationTests.Gateway;
using AuctionServer.TestSupport;
using Docker.DotNet.Models;
using DotNet.Testcontainers.Builders;
using DotNet.Testcontainers.Configurations;
using DotNet.Testcontainers.Containers;
using DotNet.Testcontainers.Networks;
using Testcontainers.PostgreSql;

namespace AuctionServer.Api.Tests.IntegrationTests.Keycloak;

[CollectionDefinition(KeycloakCollection.Name)]
public sealed class KeycloakCollection : ICollectionFixture<KeycloakFixture>
{
    public const string Name = "Keycloak";
}

public sealed class KeycloakFixture : IAsyncLifetime
{
    public const string Realm = "auctionserver";
    public const string ApiClientSecret = "test-api-client-secret";
    public const string BotsClientSecret = "test-bots-client-secret";
    public const string LoginClientSecret = "test-login-client-secret";

    private const string PostgresPassword = "test-postgres-password";
    private const string DatabasePassword = "test-keycloak-db-password";
    private const string AdminPassword = "test-keycloak-admin-password";
    private const ushort HttpPort = 8080;
    private const ushort ManagementPort = 9000;

    private static readonly string Files = Path.Combine(AppContext.BaseDirectory, "keycloak");

    private readonly INetwork _network;
    private readonly PostgreSqlContainer _postgres;
    private readonly IContainer _keycloak;
    private readonly IContainer _gateway;

    public KeycloakFixture()
    {
        var compose = File.ReadAllText(Path.Combine(Files, "compose.yaml"));
        var service = ComposeService(compose);
        var environment = ComposeEnvironment(service);
        PublicIssuer = $"{environment["KC_HOSTNAME"]}/realms/{Realm}";
        HealthStartPeriod = ComposeStartPeriod(service);
        SpaOrigin = environment["SPA_ORIGIN"];

        _network = new NetworkBuilder()
            .WithCreateParameterModifier(network => network.IPAM = new IPAM
            {
                Config = [new IPAMConfig { Subnet = environment["KC_PROXY_TRUSTED_ADDRESSES"] }]
            })
            .Build();
        _postgres = new PostgreSqlBuilder(TestDatabase.Image)
            .WithNetwork(_network)
            .WithNetworkAliases("postgres")
            .WithDatabase("auctionserver")
            .WithUsername("auction")
            .WithPassword(PostgresPassword)
            .WithResourceMapping(File.ReadAllBytes(Path.Combine(Files, "db-init.sh")), "/db-init.sh")
            .WithResourceMapping(Encoding.UTF8.GetBytes(PostgresPassword), "/run/secrets/postgres_password")
            .WithResourceMapping(Encoding.UTF8.GetBytes(DatabasePassword), "/run/secrets/keycloak_db_password")
            .Build();

        var keycloak = new ContainerBuilder(ComposeImage(compose))
            .WithNetwork(_network)
            .WithNetworkAliases("keycloak")
            .WithCommand("start", "--import-realm")
            .WithEnvironment(environment)
            .WithEnvironment("KC_DB_PASSWORD", DatabasePassword)
            .WithEnvironment("KC_BOOTSTRAP_ADMIN_PASSWORD", AdminPassword)
            .WithEnvironment("API_CLIENT_SECRET", ApiClientSecret)
            .WithEnvironment("BOTS_CLIENT_SECRET", BotsClientSecret)
            .WithEnvironment("LOGIN_CLIENT_SECRET", LoginClientSecret)
            .WithResourceMapping(File.ReadAllBytes(Path.Combine(Files, "realm.json")), "/opt/keycloak/data/import/realm.json")
            .WithPortBinding(HttpPort, true)
            .WithPortBinding(ManagementPort, true)
            .WithWaitStrategy(Wait.ForUnixContainer().UntilHttpRequestIsSucceeded(
                request => request.ForPort(ManagementPort).ForPath("/auth/health/ready"),
                strategy => strategy.WithMode(WaitStrategyMode.Running).WithTimeout(TimeSpan.FromMinutes(5))));

        foreach (var jar in Directory.GetFiles(Path.Combine(Files, "providers"), "*.jar"))
            keycloak = keycloak.WithResourceMapping(File.ReadAllBytes(jar), $"/opt/keycloak/providers/{Path.GetFileName(jar)}");

        _keycloak = keycloak.Build();
        _gateway = GatewayFixture.CreateGateway(_network);
    }

    public string PublicIssuer { get; }

    public Uri BaseAddress => new($"http://{_keycloak.Hostname}:{_keycloak.GetMappedPublicPort(HttpPort)}/auth/");

    public Uri GatewayAddress => new($"http://{_gateway.Hostname}:{_gateway.GetMappedPublicPort(80)}/auth/");

    public TimeSpan StartupTime { get; private set; }

    public TimeSpan HealthStartPeriod { get; }

    public string SpaOrigin { get; }

    private string RedirectUri => $"{SpaOrigin}/";

    public HttpClient CreateClient() => new() { BaseAddress = BaseAddress };

    public async Task<JsonElement> RequestTokenAsync(Dictionary<string, string> form)
    {
        var response = await PostTokenAsync(form);
        await EnsureAsync(response, HttpStatusCode.OK, "Token request");
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    public Task<HttpResponseMessage> RefreshPlayerTokenAsync(string refreshToken) => PostTokenAsync(new()
    {
        ["grant_type"] = "refresh_token",
        ["client_id"] = "game-spa",
        ["refresh_token"] = refreshToken
    });

    public Task<HttpResponseMessage> PostBotTokenAsync(string email, string password) => PostTokenAsync(new()
    {
        ["grant_type"] = "password",
        ["client_id"] = "bots",
        ["client_secret"] = BotsClientSecret,
        ["username"] = email,
        ["password"] = password
    });

    public async Task<JsonElement> RequestBotTokenAsync(string email, string password)
    {
        var response = await PostBotTokenAsync(email, password);
        await EnsureAsync(response, HttpStatusCode.OK, "Token request");
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    public Task<JsonElement> RequestLoginTokenAsync(string email, string password) => RequestTokenAsync(new()
    {
        ["grant_type"] = "password",
        ["client_id"] = "game-login",
        ["client_secret"] = LoginClientSecret,
        ["username"] = email,
        ["password"] = password
    });

    public Task<HttpResponseMessage> RequestPublicPasswordGrantAsync(string clientId, string email, string password) =>
        PostTokenAsync(new()
        {
            ["grant_type"] = "password",
            ["client_id"] = clientId,
            ["username"] = email,
            ["password"] = password
        });

    public Task<HttpResponseMessage> OpenLoginPageAsync(HttpClient browser, string challenge) => browser.GetAsync(
        $"realms/{Realm}/protocol/openid-connect/auth?client_id=game-spa&response_type=code&scope=openid" +
        $"&redirect_uri={Uri.EscapeDataString(RedirectUri)}&code_challenge={challenge}&code_challenge_method=S256");

    public async Task<JsonElement> RequestPlayerTokenAsync(string email, string password, Uri? entry = null)
    {
        entry ??= BaseAddress;
        var verifier = Base64Url.EncodeToString(RandomNumberGenerator.GetBytes(32));
        var challenge = Base64Url.EncodeToString(SHA256.HashData(Encoding.ASCII.GetBytes(verifier)));
        using var browser = new HttpClient(new HttpClientHandler { AllowAutoRedirect = false, UseCookies = false })
        {
            BaseAddress = entry
        };

        var page = await OpenLoginPageAsync(browser, challenge);
        await EnsureAsync(page, HttpStatusCode.OK, "Login page");
        var form = Regex.Match(await page.Content.ReadAsStringAsync(), @"<form id=""kc-form-login""[^>]* action=""([^""]+)""");
        if (!form.Success)
            throw new InvalidOperationException("No login form found on the Keycloak login page.");

        var login = new HttpRequestMessage(
            HttpMethod.Post, new Uri(entry, new Uri(WebUtility.HtmlDecode(form.Groups[1].Value)).PathAndQuery))
        {
            Content = new FormUrlEncodedContent(new Dictionary<string, string> { ["username"] = email, ["password"] = password })
        };
        login.Headers.Add("Cookie", string.Join("; ", page.Headers.GetValues("Set-Cookie").Select(cookie => cookie.Split(';')[0])));
        var redirect = await browser.SendAsync(login);
        await EnsureAsync(redirect, HttpStatusCode.Found, "Login");

        var code = HttpUtility.ParseQueryString(redirect.Headers.Location!.Query)["code"]
            ?? throw new InvalidOperationException($"Login did not return a code: {redirect.Headers.Location}");
        var exchange = await browser.PostAsync($"realms/{Realm}/protocol/openid-connect/token", new FormUrlEncodedContent(
            new Dictionary<string, string>
            {
                ["grant_type"] = "authorization_code",
                ["client_id"] = "game-spa",
                ["code"] = code,
                ["redirect_uri"] = RedirectUri,
                ["code_verifier"] = verifier
            }));
        await EnsureAsync(exchange, HttpStatusCode.OK, "Code exchange");
        return await exchange.Content.ReadFromJsonAsync<JsonElement>();
    }

    public async Task CreateUserAsync(Guid publicUserId, string email, string role, object credential)
    {
        var serviceToken = await RequestTokenAsync(new()
        {
            ["grant_type"] = "client_credentials",
            ["client_id"] = "api-service",
            ["client_secret"] = ApiClientSecret
        });

        using var client = CreateClient();
        client.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", serviceToken.GetProperty("access_token").GetString());
        var response = await client.PostAsJsonAsync($"admin/realms/{Realm}/users", new
        {
            username = email,
            email,
            enabled = true,
            attributes = new { publicUserId = new[] { publicUserId.ToString() } },
            groups = new[] { $"/{role}" },
            credentials = new[] { credential }
        });
        await EnsureAsync(response, HttpStatusCode.Created, "User creation");
    }

    public async Task InitializeAsync()
    {
        await _network.CreateAsync();
        await _postgres.StartAsync();

        var init = await _postgres.ExecAsync(["/bin/sh", "/db-init.sh"]);
        if (init.ExitCode != 0)
            throw new InvalidOperationException($"db-init.sh failed: {init.Stderr}");

        try
        {
            await _keycloak.StartAsync();
        }
        catch (Exception e)
        {
            var (stdout, stderr) = await _keycloak.GetLogsAsync(timestampsEnabled: false);
            throw new InvalidOperationException($"Keycloak did not become ready.\n{stdout}\n{stderr}", e);
        }

        StartupTime = DateTime.UtcNow - _keycloak.StartedTime;
        await _gateway.StartAsync();
    }

    public async Task DisposeAsync()
    {
        await _gateway.DisposeAsync();
        await _keycloak.DisposeAsync();
        await _postgres.DisposeAsync();
        await _network.DisposeAsync();
    }

    private async Task<HttpResponseMessage> PostTokenAsync(Dictionary<string, string> form)
    {
        using var client = CreateClient();
        return await client.PostAsync($"realms/{Realm}/protocol/openid-connect/token", new FormUrlEncodedContent(form));
    }

    private static async Task EnsureAsync(HttpResponseMessage response, HttpStatusCode expected, string action)
    {
        if (response.StatusCode != expected)
            throw new InvalidOperationException(
                $"{action} answered {(int)response.StatusCode}: {await response.Content.ReadAsStringAsync()}");
    }

    private static string ComposeImage(string compose)
    {
        var image = Regex.Match(compose, @"quay\.io/keycloak/keycloak:[0-9.]+");
        return image.Success
            ? image.Value
            : throw new InvalidOperationException("No Keycloak image found in the copied compose.yaml.");
    }

    private static string ComposeService(string compose)
    {
        var service = Regex.Match(compose, @"^  keycloak:\n(?:    .*\n|\n)+", RegexOptions.Multiline);
        return service.Success
            ? service.Value
            : throw new InvalidOperationException("No keycloak service found in the copied compose.yaml.");
    }

    private static Dictionary<string, string> ComposeEnvironment(string service)
    {
        var environment = Regex.Matches(service, @"^      ([A-Z_]+): ""(.*)""$", RegexOptions.Multiline)
            .ToDictionary(entry => entry.Groups[1].Value, entry => entry.Groups[2].Value);
        return environment.Count > 0
            ? environment
            : throw new InvalidOperationException("No Keycloak environment found in the copied compose.yaml.");
    }

    private static TimeSpan ComposeStartPeriod(string service)
    {
        var period = Regex.Match(service, @"start_period: (\d+)s");
        return period.Success
            ? TimeSpan.FromSeconds(int.Parse(period.Groups[1].Value))
            : throw new InvalidOperationException("No Keycloak start_period found in the copied compose.yaml.");
    }
}
