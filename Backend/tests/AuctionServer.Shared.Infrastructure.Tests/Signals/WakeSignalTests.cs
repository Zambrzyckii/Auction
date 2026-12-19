using System.Diagnostics;
using AuctionServer.Shared.Infrastructure.Signals;

namespace AuctionServer.Shared.Infrastructure.Tests.Signals;

public class WakeSignalTests
{
    [Fact]
    public async Task WaitAsync_WhenSetBeforeWait_ShouldReturnTrueImmediately()
    {
        var signal = new WakeSignal();
        signal.Set();
        var stopwatch = Stopwatch.StartNew();

        var woken = await signal.WaitAsync(TimeSpan.FromSeconds(10), CancellationToken.None);

        Assert.True(woken);
        Assert.True(stopwatch.Elapsed < TimeSpan.FromSeconds(1));
    }

    [Fact]
    public async Task WaitAsync_WhenNoSignal_ShouldReturnFalseAfterTimeout()
    {
        var signal = new WakeSignal();

        var woken = await signal.WaitAsync(TimeSpan.FromMilliseconds(50), CancellationToken.None);

        Assert.False(woken);
    }

    [Fact]
    public async Task WaitAsync_WhenSetTwiceBeforeWait_ShouldCoalesceToOneSignal()
    {
        var signal = new WakeSignal();
        signal.Set();
        signal.Set();

        var first = await signal.WaitAsync(TimeSpan.FromMilliseconds(50), CancellationToken.None);
        var second = await signal.WaitAsync(TimeSpan.FromMilliseconds(50), CancellationToken.None);

        Assert.True(first);
        Assert.False(second);
    }

    [Fact]
    public async Task WaitAsync_WhenTokenCancelled_ShouldReturnFalseWithoutThrowing()
    {
        var signal = new WakeSignal();
        using var cts = new CancellationTokenSource();
        cts.Cancel();
        var stopwatch = Stopwatch.StartNew();

        var woken = await signal.WaitAsync(TimeSpan.FromSeconds(10), cts.Token);

        Assert.False(woken);
        Assert.True(stopwatch.Elapsed < TimeSpan.FromSeconds(1));
    }

    [Fact]
    public async Task WaitAsync_WhenSetWhileWaiting_ShouldReturnTrue()
    {
        var signal = new WakeSignal();
        var stopwatch = Stopwatch.StartNew();

        var waiting = signal.WaitAsync(TimeSpan.FromSeconds(10), CancellationToken.None);
        await Task.Delay(50);
        signal.Set();

        Assert.True(await waiting);
        Assert.True(stopwatch.Elapsed < TimeSpan.FromSeconds(5));
    }
}
