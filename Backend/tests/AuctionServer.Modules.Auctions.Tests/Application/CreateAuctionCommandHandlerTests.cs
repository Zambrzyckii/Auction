using System.Text.Json;
using AuctionServer.Modules.Auctions.Application.Commands.CreateAuction;
using AuctionServer.Modules.Auctions.Domain.Enums;
using AuctionServer.Modules.Auctions.Domain.Exceptions;
using AuctionServer.Shared.Integration.Events.Items;

namespace AuctionServer.Modules.Auctions.Tests.Application;

public class CreateAuctionCommandHandlerTests
{
    private readonly FakeAuctionRepository _repository = new();
    private readonly CreateAuctionCommandHandler _handler;

    public CreateAuctionCommandHandlerTests() => _handler = new CreateAuctionCommandHandler(_repository);

    [Fact]
    public async Task Handle_WhenCommandIsValid_ShouldReturnPublicIdOfPendingAuction()
    {
        var command = new CreateAuctionCommand(Guid.NewGuid(), Guid.NewGuid(), 40m, DateTimeOffset.UtcNow.AddHours(1));

        var id = await _handler.Handle(command, CancellationToken.None);

        var auction = Assert.Single(_repository.CreatedAuctions);
        Assert.Equal(id, auction.PublicAuctionId);
        Assert.Equal(AuctionStatus.Pending, auction.Status);
        Assert.Equal(40m, auction.CurrentPrice);
    }

    [Fact]
    public async Task Handle_WhenCommandIsValid_ShouldRequestItemLockForTheNewAuction()
    {
        var command = new CreateAuctionCommand(Guid.NewGuid(), Guid.NewGuid(), 40m, DateTimeOffset.UtcNow.AddHours(1));

        var id = await _handler.Handle(command, CancellationToken.None);

        var outbox = Assert.Single(_repository.SavedOutbox);
        Assert.Equal(nameof(ItemLockRequestedEvent), outbox.Type);
        var lockRequested = JsonSerializer.Deserialize<ItemLockRequestedEvent>(outbox.Content)!;
        Assert.Equal(outbox.Id, lockRequested.EventId);
        Assert.Equal(id, lockRequested.PublicAuctionId);
        Assert.Equal(command.ItemId, lockRequested.PublicItemId);
        Assert.Equal(command.SellerId, lockRequested.SellerUserId);
    }

    [Fact]
    public async Task Handle_WhenEndsOnHasOffset_ShouldStoreItAsUtc()
    {
        var endsOn = DateTimeOffset.UtcNow.AddHours(3).ToOffset(TimeSpan.FromHours(2));
        var command = new CreateAuctionCommand(Guid.NewGuid(), Guid.NewGuid(), 40m, endsOn);

        await _handler.Handle(command, CancellationToken.None);

        var auction = Assert.Single(_repository.CreatedAuctions);
        Assert.Equal(endsOn.UtcDateTime, auction.EndsOn);
        Assert.Equal(DateTimeKind.Utc, auction.EndsOn.Kind);
    }

    [Fact]
    public async Task Handle_WhenEndsOnIsLessThanMinuteAway_ShouldThrowAndPersistNothing()
    {
        var command = new CreateAuctionCommand(Guid.NewGuid(), Guid.NewGuid(), 40m, DateTimeOffset.UtcNow.AddSeconds(30));

        await Assert.ThrowsAsync<AuctionExceptions.InvalidAuctionEndDateException>(() =>
            _handler.Handle(command, CancellationToken.None));

        Assert.Empty(_repository.CreatedAuctions);
        Assert.Empty(_repository.SavedOutbox);
    }
}
