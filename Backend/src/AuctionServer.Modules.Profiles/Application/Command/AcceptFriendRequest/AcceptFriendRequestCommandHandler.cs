using AuctionServer.Modules.Profiles.Application.Interfaces;
using AuctionServer.Modules.Profiles.Domain;
using AuctionServer.Modules.Profiles.Domain.Enums;
using MediatR;

namespace AuctionServer.Modules.Profiles.Application.Command.AcceptFriendRequest;

public sealed class AcceptFriendRequestCommandHandler(IProfilesRepository repository)
    : IRequestHandler<AcceptFriendRequestCommand>
{
    public async Task Handle(AcceptFriendRequestCommand request, CancellationToken token)
    {
        var friendship = await repository.GetFriendshipAsync(request.PublicFriendshipId, token);

        var wasPending = friendship.Status == FriendshipStatus.Pending;
        var requesterFriendCount = await repository.CountAcceptedFriendshipsAsync(friendship.RequesterId, token);
        var addresseeFriendCount = await repository.CountAcceptedFriendshipsAsync(friendship.AddresseeId, token);

        friendship.Accept(request.UserId);
        if (wasPending)
            FriendshipPolicy.EnsureWithinLimit(requesterFriendCount, addresseeFriendCount);

        await repository.SaveChangesAsync(token);
    }
}
