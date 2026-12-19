using AuctionServer.Modules.Profiles.Application.Command.AcceptFriendRequest;
using AuctionServer.Modules.Profiles.Domain.Entities;
using AuctionServer.Modules.Profiles.Domain.Enums;
using AuctionServer.Modules.Profiles.Domain.Exceptions;
using AuctionServer.Modules.Profiles.Tests.Application.Fakes;

namespace AuctionServer.Modules.Profiles.Tests.Application;

public class AcceptFriendRequestCommandHandlerTests
{
    private readonly InMemoryProfilesRepository _repository = new();
    private readonly UserProfile _requester;
    private readonly UserProfile _addressee;
    private readonly Friendship _request;

    public AcceptFriendRequestCommandHandlerTests()
    {
        _requester = _repository.AddNewProfile("requester");
        _addressee = _repository.AddNewProfile("addressee");
        _request = Friendship.Create(_requester.UserId, _addressee.UserId, DateTime.UtcNow);
        _repository.Friendships.Add(_request);
    }

    private Task AcceptAsync(Guid callerId) =>
        new AcceptFriendRequestCommandHandler(_repository)
            .Handle(new AcceptFriendRequestCommand(callerId, _request.PublicFriendshipId), CancellationToken.None);

    [Fact]
    public async Task Handle_WhenAddresseeAccepts_ShouldAcceptAndSave()
    {
        await AcceptAsync(_addressee.UserId);

        Assert.Equal(FriendshipStatus.Accepted, _request.Status);
        Assert.Equal(1, _repository.SaveCalls);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task Handle_WhenEitherSideIsAtFriendLimit_ShouldThrowLimitReachedWithoutSaving(bool requesterIsFull)
    {
        var fullUser = requesterIsFull ? _requester.UserId : _addressee.UserId;
        _repository.AcceptedCountOverrides[fullUser] = Friendship.MaxFriends;

        await Assert.ThrowsAsync<ProfilesExceptions.FriendLimitReachedException>(() =>
            AcceptAsync(_addressee.UserId));

        Assert.Equal(0, _repository.SaveCalls);
    }

    [Fact]
    public async Task Handle_WhenBothSidesAreJustBelowFriendLimit_ShouldAccept()
    {
        _repository.AcceptedCountOverrides[_requester.UserId] = Friendship.MaxFriends - 1;
        _repository.AcceptedCountOverrides[_addressee.UserId] = Friendship.MaxFriends - 1;

        await AcceptAsync(_addressee.UserId);

        Assert.Equal(FriendshipStatus.Accepted, _request.Status);
    }

    [Fact]
    public async Task Handle_WhenCallerIsNotAddresseeAndSideIsAtFriendLimit_ShouldThrowNotFound()
    {
        _repository.AcceptedCountOverrides[_addressee.UserId] = Friendship.MaxFriends;

        await Assert.ThrowsAsync<ProfilesExceptions.FriendRequestNotFoundException>(() =>
            AcceptAsync(_requester.UserId));

        Assert.Equal(FriendshipStatus.Pending, _request.Status);
        Assert.Equal(0, _repository.SaveCalls);
    }

    [Fact]
    public async Task Handle_WhenAlreadyAcceptedAndSideIsAtFriendLimit_ShouldStayNoOp()
    {
        _request.Accept(_addressee.UserId);
        _repository.AcceptedCountOverrides[_addressee.UserId] = Friendship.MaxFriends;

        await AcceptAsync(_addressee.UserId);

        Assert.Equal(FriendshipStatus.Accepted, _request.Status);
    }
}
