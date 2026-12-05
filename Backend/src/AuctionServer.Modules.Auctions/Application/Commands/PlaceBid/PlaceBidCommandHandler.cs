using AuctionServer.Modules.Auctions.Application.Interfaces.Persistence;
using AuctionServer.Shared.Infrastructure.Outbox;
using AuctionServer.Shared.Integration.Events.Funds;
using MediatR;

namespace AuctionServer.Modules.Auctions.Application.Commands.PlaceBid;

public sealed class PlaceBidCommandHandler(IAuctionRepository repository) : IRequestHandler<PlaceBidCommand>
{
    public async Task Handle(PlaceBidCommand command, CancellationToken token)
    {
        var currentAuction = await repository.GetAuctionByIdAsync(command.PublicAuctionId, token);

        var eventId = Guid.NewGuid();
        currentAuction.RequestBid(command.BidderId, command.NewPrice, eventId);

        var outboxMessage = OutboxMessage.From(new FundsLockRequestedEvent(eventId, currentAuction.PublicAuctionId,
                command.BidderId, command.NewPrice));

        await repository.SaveChangesWithOutboxAsync(outboxMessage, token);
    }
}