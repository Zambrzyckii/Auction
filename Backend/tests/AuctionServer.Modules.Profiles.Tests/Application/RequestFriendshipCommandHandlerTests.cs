using AuctionServer.Modules.Profiles.Application.Command.RequestFriendship;
using AuctionServer.Modules.Profiles.Domain.Entities;
using AuctionServer.Modules.Profiles.Domain.Enums;
using AuctionServer.Modules.Profiles.Domain.Exceptions;
using AuctionServer.Modules.Profiles.Tests.Application.Fakes;

namespace AuctionServer.Modules.Profiles.Tests.Application;

public class RequestFriendshipCommandHandlerTests
{
    private readonly InMemoryProfilesRepository _repository = new();
    private readonly UserProfile _requester;
    private readonly UserProfile _target;

    public RequestFriendshipCommandHandlerTests()
    {
        _requester = _repository.AddNewProfile("requester");
        _target = _repository.AddNewProfile("target");
    }

    private Task<FriendRequestDto> SendAsync(Guid from, Guid to) =>
        new RequestFriendshipCommandHandler(_repository)
            .Handle(new RequestFriendshipCommand(from, to), CancellationToken.None);

    [Fact]
    public async Task Handle_WhenNoFriendshipExists_ShouldStorePendingRequest()
    {
        var result = await SendAsync(_requester.UserId, _target.UserId);

        var stored = Assert.Single(_repository.Friendships);
        Assert.Equal(FriendshipStatus.Pending, result.Status);
        Assert.Equal(stored.PublicFriendshipId, result.PublicFriendshipId);
        Assert.Equal(_requester.UserId, stored.RequesterId);
        Assert.Equal(_target.UserId, stored.AddresseeId);
    }

    [Fact]
    public async Task Handle_WhenTargetProfileDoesNotExist_ShouldThrowNotFound()
    {
        await Assert.ThrowsAsync<ProfilesExceptions.ProfileNotFoundException>(() =>
            SendAsync(_requester.UserId, Guid.NewGuid()));

        Assert.Empty(_repository.Friendships);
    }

    [Fact]
    public async Task Handle_WhenTargetIsYourself_ShouldThrowInvalidRequest()
    {
        await Assert.ThrowsAsync<ProfilesExceptions.InvalidFriendRequestException>(() =>
            SendAsync(_requester.UserId, _requester.UserId));

        Assert.Empty(_repository.Friendships);
    }

    [Fact]
    public async Task Handle_WhenTargetAlreadyRequestedYou_ShouldAcceptTheExistingRequest()
    {
        var incoming = Friendship.Create(_target.UserId, _requester.UserId, DateTime.UtcNow);
        _repository.Friendships.Add(incoming);

        var result = await SendAsync(_requester.UserId, _target.UserId);

        Assert.Equal(FriendshipStatus.Accepted, result.Status);
        Assert.Equal(incoming.PublicFriendshipId, result.PublicFriendshipId);
        Assert.Equal(FriendshipStatus.Accepted, incoming.Status);
        Assert.Single(_repository.Friendships);
        Assert.Equal(1, _repository.SaveCalls);
    }

    [Fact]
    public async Task Handle_WhenYouAlreadyRequestedTarget_ShouldThrowAlreadyExists()
    {
        _repository.Friendships.Add(Friendship.Create(_requester.UserId, _target.UserId, DateTime.UtcNow));

        await Assert.ThrowsAsync<ProfilesExceptions.FriendshipAlreadyExistsException>(() =>
            SendAsync(_requester.UserId, _target.UserId));

        Assert.Single(_repository.Friendships);
    }

    [Fact]
    public async Task Handle_WhenAlreadyFriends_ShouldThrowAlreadyExistsInEitherDirection()
    {
        var friendship = Friendship.Create(_target.UserId, _requester.UserId, DateTime.UtcNow);
        friendship.Accept(_requester.UserId);
        _repository.Friendships.Add(friendship);

        await Assert.ThrowsAsync<ProfilesExceptions.FriendshipAlreadyExistsException>(() =>
            SendAsync(_requester.UserId, _target.UserId));
        await Assert.ThrowsAsync<ProfilesExceptions.FriendshipAlreadyExistsException>(() =>
            SendAsync(_target.UserId, _requester.UserId));
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task Handle_WhenEitherSideIsAtFriendLimit_ShouldThrowLimitReached(bool requesterIsFull)
    {
        var fullUser = requesterIsFull ? _requester.UserId : _target.UserId;
        _repository.AcceptedCountOverrides[fullUser] = Friendship.MaxFriends;

        await Assert.ThrowsAsync<ProfilesExceptions.FriendLimitReachedException>(() =>
            SendAsync(_requester.UserId, _target.UserId));

        Assert.Empty(_repository.Friendships);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task Handle_WhenTargetAlreadyRequestedYouAndEitherSideIsAtFriendLimit_ShouldThrowLimitReached(
        bool requesterIsFull)
    {
        var incoming = Friendship.Create(_target.UserId, _requester.UserId, DateTime.UtcNow);
        _repository.Friendships.Add(incoming);
        var fullUser = requesterIsFull ? _requester.UserId : _target.UserId;
        _repository.AcceptedCountOverrides[fullUser] = Friendship.MaxFriends;

        await Assert.ThrowsAsync<ProfilesExceptions.FriendLimitReachedException>(() =>
            SendAsync(_requester.UserId, _target.UserId));

        Assert.Equal(FriendshipStatus.Pending, incoming.Status);
        Assert.Equal(0, _repository.SaveCalls);
    }

    [Fact]
    public async Task Handle_WhenBothSidesAreJustBelowFriendLimit_ShouldStoreRequest()
    {
        _repository.AcceptedCountOverrides[_requester.UserId] = Friendship.MaxFriends - 1;
        _repository.AcceptedCountOverrides[_target.UserId] = Friendship.MaxFriends - 1;

        await SendAsync(_requester.UserId, _target.UserId);

        Assert.Single(_repository.Friendships);
    }
}
