using AuctionServer.Modules.Profiles.Application.Interfaces;
using AuctionServer.Modules.Profiles.Domain.Enums;
using AuctionServer.Modules.Profiles.Domain.Exceptions;
using MediatR;

namespace AuctionServer.Modules.Profiles.Application.Command.AcceptFriendRequest;

public sealed class AcceptFriendRequestCommandHandler(IProfilesRepository repository)
    : IRequestHandler<AcceptFriendRequestCommand>
{
    public async Task Handle(AcceptFriendRequestCommand request, CancellationToken token)
    {
        var friendship = await repository.GetFriendshipAsync(request.PublicFriendshipId, token);

        var limitReached = friendship.Status == FriendshipStatus.Pending
            && await FriendLimit.IsReachedAsync(repository, friendship.RequesterId, friendship.AddresseeId, token);

        friendship.Accept(request.UserId);
        if (limitReached)
            throw new ProfilesExceptions.FriendLimitReachedException();

        await repository.SaveChangesAsync(token);
    }
}
