using AuctionServer.Shared.Infrastructure.Outbox;
using AuctionServer.Shared.Infrastructure.Signals;
using AuctionServer.Shared.Integration.Messaging;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;

namespace AuctionServer.Shared.Infrastructure.Tests.IntegrationTests;

[Collection(OutboxIntegrationCollection.Name)]
public class OutboxProcessorTests(OutboxPostgresFixture fixture)
{
    private sealed class ThrowingPublisher(Exception exception) : IIntegrationEventPublisher
    {
        public int Calls { get; private set; }

        public Task PublishAsync(Guid messageId, string type, string content, CancellationToken token)
        {
            Calls++;
            throw exception;
        }
    }

    private sealed class AcceptingPublisher : IIntegrationEventPublisher
    {
        public Task PublishAsync(Guid messageId, string type, string content, CancellationToken token) =>
            Task.CompletedTask;
    }

    private ServiceProvider BuildProvider(IIntegrationEventPublisher publisher)
    {
        var services = new ServiceCollection();
        services.AddDbContext<OutboxTestDbContext>(options => options.UseNpgsql(fixture.ConnectionString));
        services.AddOutboxProcessor<OutboxTestDbContext>("Test");
        services.AddSingleton(publisher);
        return services.BuildServiceProvider();
    }

    private async Task<bool> IsProcessedWithinAsync(Guid id, TimeSpan within)
    {
        var deadline = DateTime.UtcNow + within;
        while (DateTime.UtcNow < deadline)
        {
            var rows = await LoadAllAsync();
            if (rows.Single(row => row.Id == id).ProcessedOn is not null)
                return true;
            await Task.Delay(100);
        }

        return false;
    }

    private async Task<(Guid First, Guid Second)> SeedTwoPendingAsync()
    {
        await using var context = fixture.CreateContext();
        var first = new OutboxMessage { Id = Guid.NewGuid(), Type = "TestEvent", Content = "{}" };
        var second = new OutboxMessage { Id = Guid.NewGuid(), Type = "TestEvent", Content = "{}" };
        context.OutboxMessages.AddRange(first, second);
        await context.SaveChangesAsync();
        return (first.Id, second.Id);
    }

    private async Task<List<OutboxMessage>> LoadAllAsync()
    {
        await using var context = fixture.CreateContext();
        return await context.OutboxMessages.AsNoTracking().ToListAsync();
    }

    [Fact]
    public async Task RunPassAsync_WhenTransportIsUnavailable_ShouldKeepRowsPendingWithoutCountingAttempts()
    {
        await fixture.ResetAsync();
        await SeedTwoPendingAsync();
        var publisher = new ThrowingPublisher(
            new TransportUnavailableException("broker down", new InvalidOperationException()));
        await using var provider = BuildProvider(publisher);
        var processor = new OutboxProcessor<OutboxTestDbContext>(
            provider, "Test", NullLogger<OutboxProcessor<OutboxTestDbContext>>.Instance, new WakeSignal());

        var pass = await processor.RunPassAsync(CancellationToken.None);

        Assert.Equal(0, pass.Claimed);
        Assert.True(pass.TransportUnavailable);
        Assert.Equal(1, publisher.Calls);
        var rows = await LoadAllAsync();
        Assert.Equal(2, rows.Count);
        Assert.All(rows, row =>
        {
            Assert.Null(row.ProcessedOn);
            Assert.False(row.IsDead);
            Assert.Equal(1, row.AttemptCount);
            Assert.Empty(row.Errors);
            Assert.Null(row.LeasedUntil);
        });
    }

    [Fact]
    public async Task RunPassAsync_WhenPublishItselfFails_ShouldStillCountTheAttempt()
    {
        await fixture.ResetAsync();
        await SeedTwoPendingAsync();
        var publisher = new ThrowingPublisher(new InvalidOperationException("poison"));
        await using var provider = BuildProvider(publisher);
        var processor = new OutboxProcessor<OutboxTestDbContext>(
            provider, "Test", NullLogger<OutboxProcessor<OutboxTestDbContext>>.Instance, new WakeSignal());

        var pass = await processor.RunPassAsync(CancellationToken.None);

        Assert.Equal(2, pass.Claimed);
        Assert.Equal(2, publisher.Calls);
        var rows = await LoadAllAsync();
        Assert.All(rows, row =>
        {
            Assert.Null(row.ProcessedOn);
            Assert.Equal(2, row.AttemptCount);
            Assert.Contains("poison", row.Errors);
            Assert.NotNull(row.NextAttemptOn);
        });
    }

    [Fact]
    public async Task RunPassAsync_WhenRowsArePending_ShouldReturnClaimedCount()
    {
        await fixture.ResetAsync();
        await SeedTwoPendingAsync();
        await using var provider = BuildProvider(new AcceptingPublisher());
        var processor = new OutboxProcessor<OutboxTestDbContext>(
            provider, "Test", NullLogger<OutboxProcessor<OutboxTestDbContext>>.Instance, new WakeSignal());

        var pass = await processor.RunPassAsync(CancellationToken.None);

        Assert.Equal(2, pass.Claimed);
        Assert.All(await LoadAllAsync(), row => Assert.NotNull(row.ProcessedOn));
    }

    [Fact]
    public async Task ExecuteAsync_WhenSignalFires_ShouldProcessBeforeFallbackPoll()
    {
        await fixture.ResetAsync();
        var (first, second) = await SeedTwoPendingAsync();
        await using var provider = BuildProvider(new AcceptingPublisher());
        var signal = provider.GetRequiredService<OutboxWakeSignal<OutboxTestDbContext>>();
        var processor = new OutboxProcessor<OutboxTestDbContext>(
            provider, "Test", NullLogger<OutboxProcessor<OutboxTestDbContext>>.Instance, signal,
            pollInterval: TimeSpan.FromSeconds(60));

        await processor.StartAsync(CancellationToken.None);
        Assert.True(await IsProcessedWithinAsync(first, TimeSpan.FromSeconds(5)));
        Assert.True(await IsProcessedWithinAsync(second, TimeSpan.FromSeconds(5)));
        var signalled = new OutboxMessage { Id = Guid.NewGuid(), Type = "TestEvent", Content = "{}" };
        using (var scope = provider.CreateScope())
        {
            var context = scope.ServiceProvider.GetRequiredService<OutboxTestDbContext>();
            context.OutboxMessages.Add(signalled);
            await context.SaveChangesAsync();
        }

        var processedBeforeFallback = await IsProcessedWithinAsync(signalled.Id, TimeSpan.FromSeconds(5));
        await processor.StopAsync(CancellationToken.None);

        Assert.True(processedBeforeFallback);
    }

    [Fact]
    public async Task ExecuteAsync_WhenTransportIsUnavailable_ShouldIgnoreSignalUntilFallbackPoll()
    {
        await fixture.ResetAsync();
        await SeedTwoPendingAsync();
        var publisher = new ThrowingPublisher(
            new TransportUnavailableException("broker down", new InvalidOperationException()));
        await using var provider = BuildProvider(publisher);
        var signal = new WakeSignal();
        var processor = new OutboxProcessor<OutboxTestDbContext>(
            provider, "Test", NullLogger<OutboxProcessor<OutboxTestDbContext>>.Instance, signal,
            pollInterval: TimeSpan.FromSeconds(60));

        await processor.StartAsync(CancellationToken.None);
        var deadline = DateTime.UtcNow + TimeSpan.FromSeconds(5);
        while (publisher.Calls == 0 && DateTime.UtcNow < deadline)
            await Task.Delay(50);
        signal.Set();
        await Task.Delay(500);
        var callsAfterSignal = publisher.Calls;
        await processor.StopAsync(CancellationToken.None);

        Assert.Equal(1, callsAfterSignal);
    }
}
