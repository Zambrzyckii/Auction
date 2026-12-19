using AuctionServer.Modules.Profiles.Domain.Entities;
using AuctionServer.Modules.Profiles.Domain.Exceptions;

namespace AuctionServer.Modules.Profiles.Domain;

public static class FriendshipPolicy
{
    public static void EnsureWithinLimit(int firstFriendCount, int secondFriendCount)
    {
        if (firstFriendCount >= Friendship.MaxFriends || secondFriendCount >= Friendship.MaxFriends)
            throw new ProfilesExceptions.FriendLimitReachedException();
    }
}
