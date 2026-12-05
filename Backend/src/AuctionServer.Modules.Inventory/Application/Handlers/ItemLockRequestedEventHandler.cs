using AuctionServer.Modules.Inventory.Application.Interfaces;
using AuctionServer.Modules.Inventory.Domain.Exceptions;
using AuctionServer.Shared.Infrastructure.Outbox;
using AuctionServer.Shared.Integration.Events.Items;
using MediatR;

namespace AuctionServer.Modules.Inventory.Application.Handlers;

public sealed class ItemLockRequestedEventHandler(IItemRepository repository) : INotificationHandler<ItemLockRequestedEvent>
{
    public Task Handle(ItemLockRequestedEvent notification, CancellationToken cancellationToken)
    {
        return repository.ApplyOnceAsync(notification.EventId, async () =>
        {
            var replyId = Guid.NewGuid();
            OutboxMessage reply;

            try
            {
                var item = await repository.GetUserItemAsync(notification.SellerUserId, notification.PublicItemId, cancellationToken);
                item.LockForAuction(notification.PublicAuctionId);

                reply = OutboxMessage.From(new ItemLockedEvent(
                        replyId, notification.PublicAuctionId, item.PublicItemId, item.Name, item.Rarity.ToString(), item.OfficialPrice));
            }
            catch (Exception e) when (e is InventoryException.UserOrItemDoesntExistException or InventoryException.ItemNotAvailableException)
            {
                reply = OutboxMessage.From(new ItemLockRejectedEvent(
                        replyId, notification.PublicAuctionId, notification.PublicItemId, e.Message));
            }

            return (OutboxMessage?)reply;
        }, cancellationToken);
    }
}
