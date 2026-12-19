using AuctionServer.Shared.Infrastructure.Outbox;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace AuctionServer.Shared.Infrastructure.Tests.IntegrationTests;

[Collection(OutboxIntegrationCollection.Name)]
public class OutboxWakeInterceptorTests(OutboxPostgresFixture fixture)
{
    private static readonly TimeSpan SignalCheck = TimeSpan.FromMilliseconds(100);

    private ServiceProvider BuildProvider()
    {
        var services = new ServiceCollection();
        services.AddDbContext<OutboxTestDbContext>(options => options.UseNpgsql(fixture.ConnectionString));
        services.AddOutboxProcessor<OutboxTestDbContext>("Test");
        return services.BuildServiceProvider();
    }

    private static OutboxMessage NewMessage(Guid id) => new() { Id = id, Type = "TestEvent", Content = "{}" };

    private async Task<Guid> SeedPendingAsync()
    {
        await using var context = fixture.CreateContext();
        var message = NewMessage(Guid.NewGuid());
        context.OutboxMessages.Add(message);
        await context.SaveChangesAsync();
        return message.Id;
    }

    [Fact]
    public async Task SaveChangesAsync_WhenOutboxRowAdded_ShouldSetModuleSignal()
    {
        await fixture.ResetAsync();
        await using var provider = BuildProvider();
        var signal = provider.GetRequiredService<OutboxWakeSignal<OutboxTestDbContext>>();
        using var scope = provider.CreateScope();
        var context = scope.ServiceProvider.GetRequiredService<OutboxTestDbContext>();
        context.OutboxMessages.Add(NewMessage(Guid.NewGuid()));

        await context.SaveChangesAsync();

        Assert.True(await signal.WaitAsync(SignalCheck, CancellationToken.None));
    }

    [Fact]
    public async Task SaveChangesAsync_WhenNoOutboxRowInvolved_ShouldNotSignal()
    {
        await fixture.ResetAsync();
        await using var provider = BuildProvider();
        var signal = provider.GetRequiredService<OutboxWakeSignal<OutboxTestDbContext>>();
        using var scope = provider.CreateScope();
        var context = scope.ServiceProvider.GetRequiredService<OutboxTestDbContext>();
        context.DomainRecords.Add(new TestDomainRecord { Id = Guid.NewGuid(), Code = Guid.NewGuid().ToString() });

        await context.SaveChangesAsync();

        Assert.False(await signal.WaitAsync(SignalCheck, CancellationToken.None));
    }

    [Fact]
    public async Task SaveChangesAsync_WhenOutboxRowOnlyModified_ShouldNotSignal()
    {
        await fixture.ResetAsync();
        var id = await SeedPendingAsync();
        await using var provider = BuildProvider();
        var signal = provider.GetRequiredService<OutboxWakeSignal<OutboxTestDbContext>>();
        using var scope = provider.CreateScope();
        var context = scope.ServiceProvider.GetRequiredService<OutboxTestDbContext>();
        var message = await context.OutboxMessages.SingleAsync(m => m.Id == id);
        message.MarkAsProcessed();

        await context.SaveChangesAsync();

        Assert.False(await signal.WaitAsync(SignalCheck, CancellationToken.None));
    }

    [Fact]
    public async Task SaveChangesAsync_WhenSaveFails_ShouldNotSignal()
    {
        await fixture.ResetAsync();
        var existingId = await SeedPendingAsync();
        await using var provider = BuildProvider();
        var signal = provider.GetRequiredService<OutboxWakeSignal<OutboxTestDbContext>>();
        using var scope = provider.CreateScope();
        var context = scope.ServiceProvider.GetRequiredService<OutboxTestDbContext>();
        context.OutboxMessages.Add(NewMessage(existingId));

        await Assert.ThrowsAsync<DbUpdateException>(() => context.SaveChangesAsync());

        Assert.False(await signal.WaitAsync(SignalCheck, CancellationToken.None));
    }
}
