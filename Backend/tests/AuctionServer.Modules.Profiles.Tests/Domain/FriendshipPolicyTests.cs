using AuctionServer.Modules.Profiles.Domain;
using AuctionServer.Modules.Profiles.Domain.Entities;
using AuctionServer.Modules.Profiles.Domain.Exceptions;

namespace AuctionServer.Modules.Profiles.Tests.Domain;

public class FriendshipPolicyTests
{
    [Theory]
    [InlineData(0, 0)]
    [InlineData(Friendship.MaxFriends - 1, Friendship.MaxFriends - 1)]
    public void EnsureWithinLimit_WhenBothAreBelowLimit_ShouldPass(int firstCount, int secondCount) =>
        FriendshipPolicy.EnsureWithinLimit(firstCount, secondCount);

    [Theory]
    [InlineData(Friendship.MaxFriends, 0)]
    [InlineData(0, Friendship.MaxFriends)]
    [InlineData(Friendship.MaxFriends + 1, Friendship.MaxFriends + 1)]
    public void EnsureWithinLimit_WhenEitherIsAtOrAboveLimit_ShouldThrowLimitReached(int firstCount, int secondCount) =>
        Assert.Throws<ProfilesExceptions.FriendLimitReachedException>(() =>
            FriendshipPolicy.EnsureWithinLimit(firstCount, secondCount));
}
