using System.Text;
using System.Text.RegularExpressions;
using AuctionServer.TestSupport;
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

    private const string PostgresPassword = "test-postgres-password";
    private const string DatabasePassword = "test-keycloak-db-password";
    private const string AdminPassword = "test-keycloak-admin-password";
    private const ushort HttpPort = 8080;
    private const ushort ManagementPort = 9000;

    private static readonly string Files = Path.Combine(AppContext.BaseDirectory, "keycloak");

    private readonly INetwork _network;
    private readonly PostgreSqlContainer _postgres;
    private readonly IContainer _keycloak;

    public KeycloakFixture()
    {
        var compose = File.ReadAllText(Path.Combine(Files, "compose.yaml"));
        var environment = ComposeEnvironment(compose);
        PublicIssuer = $"{environment["KC_HOSTNAME"]}/realms/{Realm}";

        _network = new NetworkBuilder().Build();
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
            .WithCommand("start", "--import-realm")
            .WithEnvironment(environment)
            .WithEnvironment("KC_DB_PASSWORD", DatabasePassword)
            .WithEnvironment("KC_BOOTSTRAP_ADMIN_PASSWORD", AdminPassword)
            .WithEnvironment("API_CLIENT_SECRET", ApiClientSecret)
            .WithEnvironment("BOTS_CLIENT_SECRET", BotsClientSecret)
            .WithResourceMapping(File.ReadAllBytes(Path.Combine(Files, "realm.json")), "/opt/keycloak/data/import/realm.json")
            .WithPortBinding(HttpPort, true)
            .WithPortBinding(ManagementPort, true)
            .WithWaitStrategy(Wait.ForUnixContainer().UntilHttpRequestIsSucceeded(
                request => request.ForPort(ManagementPort).ForPath("/auth/health/ready"),
                strategy => strategy.WithMode(WaitStrategyMode.Running).WithTimeout(TimeSpan.FromMinutes(5))));

        foreach (var jar in Directory.GetFiles(Path.Combine(Files, "providers"), "*.jar"))
            keycloak = keycloak.WithResourceMapping(File.ReadAllBytes(jar), $"/opt/keycloak/providers/{Path.GetFileName(jar)}");

        _keycloak = keycloak.Build();
    }

    public string PublicIssuer { get; }

    public Uri BaseAddress => new($"http://{_keycloak.Hostname}:{_keycloak.GetMappedPublicPort(HttpPort)}/auth/");

    public TimeSpan StartupTime { get; private set; }

    public async Task InitializeAsync()
    {
        await _network.CreateAsync();
        await _postgres.StartAsync();

        var init = await _postgres.ExecAsync(["/bin/sh", "/db-init.sh"]);
        if (init.ExitCode != 0)
            throw new InvalidOperationException($"db-init.sh failed: {init.Stderr}");

        await _keycloak.StartAsync();
        StartupTime = DateTime.UtcNow - _keycloak.StartedTime;
    }

    public async Task DisposeAsync()
    {
        await _keycloak.DisposeAsync();
        await _postgres.DisposeAsync();
        await _network.DisposeAsync();
    }

    // The tests must run the Keycloak that compose runs, so the image and the
    // environment come from the copied compose.yaml instead of pinned constants.
    private static string ComposeImage(string compose)
    {
        var image = Regex.Match(compose, @"quay\.io/keycloak/keycloak:[0-9.]+");
        return image.Success
            ? image.Value
            : throw new InvalidOperationException("No Keycloak image found in the copied compose.yaml.");
    }

    private static Dictionary<string, string> ComposeEnvironment(string compose)
    {
        var service = Regex.Match(compose, @"^  keycloak:\n(?:    .*\n|\n)+", RegexOptions.Multiline).Value;
        var environment = Regex.Matches(service, @"^      ([A-Z_]+): ""(.*)""$", RegexOptions.Multiline)
            .ToDictionary(entry => entry.Groups[1].Value, entry => entry.Groups[2].Value);
        return environment.Count > 0
            ? environment
            : throw new InvalidOperationException("No Keycloak environment found in the copied compose.yaml.");
    }
}
