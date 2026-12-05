using MediatR;

namespace AuctionServer.Shared.Integration.Events;

public interface IIntegrationEvent : INotification
{
    Guid EventId { get; }
}
