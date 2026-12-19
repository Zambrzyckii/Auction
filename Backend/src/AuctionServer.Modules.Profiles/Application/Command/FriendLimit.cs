using AuctionServer.Modules.Profiles.Application.Interfaces;
using AuctionServer.Modules.Profiles.Domain.Entities;

namespace AuctionServer.Modules.Profiles.Application.Command;

public static class FriendLimit
{
    public static async Task<bool> IsReachedAsync(
        IProfilesRepository repository, Guid firstUserId, Guid secondUserId, CancellationToken token) =>
        await repository.CountAcceptedFriendshipsAsync(firstUserId, token) >= Friendship.MaxFriends
        || await repository.CountAcceptedFriendshipsAsync(secondUserId, token) >= Friendship.MaxFriends;
}
