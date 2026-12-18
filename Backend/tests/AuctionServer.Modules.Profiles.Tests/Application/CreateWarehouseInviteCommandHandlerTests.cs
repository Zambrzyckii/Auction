using AuctionServer.Modules.Profiles.Application.Command.CreateWarehouseInvite;
using AuctionServer.Modules.Profiles.Application.Options;
using AuctionServer.Modules.Profiles.Domain.Entities;
using AuctionServer.Modules.Profiles.Domain.Exceptions;
using AuctionServer.Modules.Profiles.Tests.Application.Fakes;

namespace AuctionServer.Modules.Profiles.Tests.Application;

public class CreateWarehouseInviteCommandHandlerTests
{
    private static readonly TimeSpan Lifetime = TimeSpan.FromMinutes(15);

    private readonly InMemoryProfilesRepository _repository = new();
    private readonly Guid _inviterId = Guid.NewGuid();
    private readonly Guid _friendId = Guid.NewGuid();

    private Task<Guid> InviteAsync(Guid friendId, Guid warehouseId) =>
        new CreateWarehouseInviteCommandHandler(_repository, new ProfilesOptions(
                new AvatarOptions(1024),
                new InviteOptions(Lifetime),
                new StorageOptions("http://localhost:8333", "avatars", true)))
            .Handle(new CreateWarehouseInviteCommand(_inviterId, friendId, warehouseId), CancellationToken.None);

    [Fact]
    public async Task Handle_WhenPlayersAreAcceptedFriends_ShouldStoreInviteFromInviterToFriend()
    {
        var friendship = Friendship.Create(_friendId, _inviterId, DateTime.UtcNow);
        friendship.Accept(_inviterId);
        _repository.Friendships.Add(friendship);
        var warehouseId = Guid.NewGuid();

        var inviteId = await InviteAsync(_friendId, warehouseId);

        var invite = Assert.Single(_repository.Invites);
        Assert.Equal(inviteId, invite.Id);
        Assert.Equal(_inviterId, invite.InviterId);
        Assert.Equal(_friendId, invite.InviteeId);
        Assert.Equal(warehouseId, invite.PublicWarehouseId);
    }

    [Fact]
    public async Task Handle_WhenPlayersAreNotRelated_ShouldThrowNotFriends()
    {
        await Assert.ThrowsAsync<ProfilesExceptions.NotFriendsException>(() =>
            InviteAsync(_friendId, Guid.NewGuid()));

        Assert.Empty(_repository.Invites);
    }

    [Fact]
    public async Task Handle_WhenFriendRequestIsStillPending_ShouldThrowNotFriends()
    {
        _repository.Friendships.Add(Friendship.Create(_inviterId, _friendId, DateTime.UtcNow));

        await Assert.ThrowsAsync<ProfilesExceptions.NotFriendsException>(() =>
            InviteAsync(_friendId, Guid.NewGuid()));

        Assert.Empty(_repository.Invites);
        Assert.Empty(_repository.PurgeThresholds);
    }

    [Fact]
    public async Task Handle_ShouldPurgeInvitesOlderThanConfiguredLifetime()
    {
        var friendship = Friendship.Create(_inviterId, _friendId, DateTime.UtcNow);
        friendship.Accept(_friendId);
        _repository.Friendships.Add(friendship);
        var before = DateTime.UtcNow;

        await InviteAsync(_friendId, Guid.NewGuid());

        var after = DateTime.UtcNow;
        var threshold = Assert.Single(_repository.PurgeThresholds);
        Assert.InRange(threshold, before - Lifetime, after - Lifetime);
    }
}
