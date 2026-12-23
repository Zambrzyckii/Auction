using System.Net;
using System.Text.RegularExpressions;
using DotNet.Testcontainers.Builders;
using DotNet.Testcontainers.Configurations;
using DotNet.Testcontainers.Containers;
using DotNet.Testcontainers.Networks;

namespace AuctionServer.Api.Tests.IntegrationTests.Gateway;

public class GatewayFixture : IAsyncLifetime
{
    private const string GatewayAlias = "gateway";

    private readonly INetwork _network;
    private readonly IContainer? _upstream;
    private readonly IContainer _gateway;

    public GatewayFixture() : this(new NetworkBuilder())
    {
    }

    protected GatewayFixture(NetworkBuilder networkBuilder, bool withUpstream = true)
    {
        _network = networkBuilder.Build();

        if (withUpstream)
        {
            _upstream = new ContainerBuilder("traefik/whoami:v1.12.0")
                .WithNetwork(_network)
                .WithNetworkAliases("api")
                .WithCommand("-port", "8080")
                .Build();
        }

        _gateway = CreateGateway(_network);
    }

    internal static IContainer CreateGateway(INetwork network)
    {
        return new ContainerBuilder(GatewayImage())
            .WithNetwork(network)
            .WithNetworkAliases(GatewayAlias)
            .WithEnvironment("NGINX_ENTRYPOINT_QUIET_LOGS", "1")
            .WithResourceMapping(
                File.ReadAllBytes(Path.Combine(AppContext.BaseDirectory, "gateway", "nginx.conf")),
                "/etc/nginx/nginx.conf")
            .WithResourceMapping(
                File.ReadAllBytes(Path.Combine(AppContext.BaseDirectory, "gateway", "server-dev.conf")),
                "/etc/nginx/server.conf")
            .WithResourceMapping(
                File.ReadAllBytes(Path.Combine(AppContext.BaseDirectory, "gateway", "server-common.conf")),
                "/etc/nginx/server-common.conf")
            .WithResourceMapping(
                File.ReadAllBytes(Path.Combine(AppContext.BaseDirectory, "gateway", "security-headers.conf")),
                "/etc/nginx/security-headers.conf")
            .WithPortBinding(80, true)
            .WithWaitStrategy(Wait.ForUnixContainer().UntilHttpRequestIsSucceeded(
                request => request.ForPath("/gateway-health").ForPort(80),
                strategy => strategy.WithMode(WaitStrategyMode.Running).WithTimeout(TimeSpan.FromSeconds(30))))
            .Build();
    }

    // The tests must run the same nginx the shipped gateway image runs, so the
    // tag comes from the copied Frontend/Dockerfile instead of a pinned constant.
    private static string GatewayImage()
    {
        var dockerfile = File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "gateway", "Dockerfile"));
        var image = Regex.Match(dockerfile, @"nginx:[0-9.]+-alpine");
        return image.Success
            ? image.Value
            : throw new InvalidOperationException("No nginx image found in the copied Frontend/Dockerfile.");
    }

    public HttpClient CreateClient()
    {
        return new HttpClient { BaseAddress = new Uri($"http://{_gateway.Hostname}:{_gateway.GetMappedPublicPort(80)}") };
    }

    public async Task<HttpStatusCode> GetFromNetworkAddressAsync(string path)
    {
        var result = await _gateway.ExecAsync(["wget", "-S", "-O", "/dev/null", $"http://{GatewayAlias}{path}"]);
        var statusLine = Regex.Match(result.Stderr, @"HTTP/1\.1 (\d{3})");

        if (!statusLine.Success)
            throw new InvalidOperationException($"wget got no HTTP response: {result.Stderr}");

        return (HttpStatusCode)int.Parse(statusLine.Groups[1].Value);
    }

    public async Task<string[]> GetAccessLogAsync()
    {
        var (stdout, _) = await _gateway.GetLogsAsync(timestampsEnabled: false);
        return stdout.Split('\n', StringSplitOptions.RemoveEmptyEntries);
    }

    public async Task InitializeAsync()
    {
        await _network.CreateAsync();
        if (_upstream is not null) await _upstream.StartAsync();
        await _gateway.StartAsync();
    }

    public async Task DisposeAsync()
    {
        await _gateway.DisposeAsync();
        if (_upstream is not null) await _upstream.DisposeAsync();
        await _network.DisposeAsync();
    }
}
