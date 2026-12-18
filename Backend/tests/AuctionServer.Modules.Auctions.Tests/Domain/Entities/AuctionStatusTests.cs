using AuctionServer.Modules.Auctions.Domain.Entities;
using AuctionServer.Modules.Auctions.Domain.Enums;
using AuctionServer.Modules.Auctions.Domain.Exceptions;

namespace AuctionServer.Modules.Auctions.Tests.Domain.Entities;

public class AuctionStatusTests
{
    private static Auction CreatePending() =>
        Auction.Create(Guid.NewGuid(), Guid.NewGuid(), 10m, DateTime.UtcNow.AddMinutes(10));

    private static Auction CreateActive()
    {
        var auction = CreatePending();
        auction.Activate("Seeded Item", "Common", 10m);
        return auction;
    }

    [Fact]
    public void Activate_WhenPending_ShouldStoreSnapshotSetActiveAndRegenerateVersion()
    {
        var auction = CreatePending();
        var versionBefore = auction.Version;

        auction.Activate("Sword", "Rare", 250m);

        Assert.Equal(AuctionStatus.Active, auction.Status);
        Assert.Equal("Sword", auction.ItemName);
        Assert.Equal("Rare", auction.ItemRarity);
        Assert.Equal(250m, auction.ItemOfficialPrice);
        Assert.NotEqual(versionBefore, auction.Version);
    }

    [Fact]
    public void Activate_WhenAlreadyActive_ShouldThrowInvalidStateTransition()
    {
        var auction = CreateActive();

        Assert.Throws<AuctionExceptions.InvalidAuctionStateTransitionException>(() => auction.Activate("Sword", "Rare", 250m));
    }

    [Fact]
    public void Cancel_WhenPending_ShouldSetCancelledAndStoreReason()
    {
        var auction = CreatePending();

        auction.Cancel("Item is not available");

        Assert.Equal(AuctionStatus.Cancelled, auction.Status);
        Assert.Equal("Item is not available", auction.CancellationReason);
    }

    [Fact]
    public void Cancel_WhenActive_ShouldThrowInvalidStateTransition()
    {
        var auction = CreateActive();

        Assert.Throws<AuctionExceptions.InvalidAuctionStateTransitionException>(() => auction.Cancel("too late"));
    }

    [Fact]
    public void CloseAuction_WhenPending_ShouldThrowInvalidStateTransition()
    {
        var auction = CreatePending();

        Assert.Throws<AuctionExceptions.InvalidAuctionStateTransitionException>(() => auction.CloseAuction());
    }

    [Fact]
    public void RequestBid_WhenPending_ShouldThrowAuctionNotActive()
    {
        var auction = CreatePending();

        Assert.Throws<AuctionExceptions.AuctionNotActiveException>(() => auction.RequestBid(Guid.NewGuid(), 100m, Guid.NewGuid()));
    }

    [Fact]
    public void RequestBid_WhenCancelled_ShouldThrowAuctionClosed()
    {
        var auction = CreatePending();
        auction.Cancel("rejected");

        Assert.Throws<AuctionExceptions.AuctionClosedException>(() => auction.RequestBid(Guid.NewGuid(), 100m, Guid.NewGuid()));
    }

    private static Auction CreateClosed()
    {
        var auction = CreateActive();
        auction.CloseAuction();
        return auction;
    }

    private static Auction CreateCancelled()
    {
        var auction = CreatePending();
        auction.Cancel("rejected");
        return auction;
    }

    [Fact]
    public void CloseAuction_WhenActive_ShouldSetClosedAndRegenerateVersion()
    {
        var auction = CreateActive();
        var versionBefore = auction.Version;

        auction.CloseAuction();

        Assert.Equal(AuctionStatus.Closed, auction.Status);
        Assert.NotEqual(versionBefore, auction.Version);
    }

    [Fact]
    public void CloseAuction_WhenAlreadyClosed_ShouldThrowInvalidStateTransition()
    {
        var auction = CreateClosed();

        Assert.Throws<AuctionExceptions.InvalidAuctionStateTransitionException>(() => auction.CloseAuction());
    }

    [Fact]
    public void CloseAuction_WhenCancelled_ShouldThrowInvalidStateTransition()
    {
        var auction = CreateCancelled();

        Assert.Throws<AuctionExceptions.InvalidAuctionStateTransitionException>(() => auction.CloseAuction());
    }

    [Fact]
    public void Activate_WhenCancelled_ShouldThrowAndKeepItemSnapshotEmpty()
    {
        var auction = CreateCancelled();

        Assert.Throws<AuctionExceptions.InvalidAuctionStateTransitionException>(() => auction.Activate("Sword", "Rare", 250m));
        Assert.Equal(AuctionStatus.Cancelled, auction.Status);
        Assert.Null(auction.ItemName);
    }

    [Fact]
    public void Activate_WhenClosed_ShouldThrowInvalidStateTransition()
    {
        var auction = CreateClosed();

        Assert.Throws<AuctionExceptions.InvalidAuctionStateTransitionException>(() => auction.Activate("Sword", "Rare", 250m));
    }

    [Fact]
    public void Cancel_WhenPending_ShouldRegenerateVersion()
    {
        var auction = CreatePending();
        var versionBefore = auction.Version;

        auction.Cancel("Item is not available");

        Assert.NotEqual(versionBefore, auction.Version);
    }

    [Fact]
    public void Cancel_WhenAlreadyCancelled_ShouldThrowAndKeepFirstReason()
    {
        var auction = CreateCancelled();

        Assert.Throws<AuctionExceptions.InvalidAuctionStateTransitionException>(() => auction.Cancel("second reason"));
        Assert.Equal("rejected", auction.CancellationReason);
    }

    [Fact]
    public void Cancel_WhenClosed_ShouldThrowInvalidStateTransition()
    {
        var auction = CreateClosed();

        Assert.Throws<AuctionExceptions.InvalidAuctionStateTransitionException>(() => auction.Cancel("too late"));
        Assert.Null(auction.CancellationReason);
    }

    [Fact]
    public void RequestBid_WhenClosed_ShouldThrowAuctionClosed()
    {
        var auction = CreateClosed();

        Assert.Throws<AuctionExceptions.AuctionClosedException>(() => auction.RequestBid(Guid.NewGuid(), 100m, Guid.NewGuid()));
    }

    [Fact]
    public void RejectedTransition_ShouldLeaveStatusAndVersionUnchanged()
    {
        var auction = CreateActive();
        var versionBefore = auction.Version;

        Assert.Throws<AuctionExceptions.InvalidAuctionStateTransitionException>(() => auction.Activate("Sword", "Rare", 250m));

        Assert.Equal(AuctionStatus.Active, auction.Status);
        Assert.Equal(versionBefore, auction.Version);
        Assert.Equal("Seeded Item", auction.ItemName);
    }

    [Fact]
    public void InvalidStateTransitionException_ShouldNameActionAndStatusWithConflictCode()
    {
        var auction = CreateClosed();

        var exception = Assert.Throws<AuctionExceptions.InvalidAuctionStateTransitionException>(() => auction.Cancel("late"));

        Assert.Equal(409, exception.StatusCode);
        Assert.Equal("Cannot Cancel an auction in status Closed", exception.Message);
    }
}
