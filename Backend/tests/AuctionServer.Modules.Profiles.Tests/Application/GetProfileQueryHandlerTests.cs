using AuctionServer.Modules.Profiles.Application.Interfaces;
using AuctionServer.Modules.Profiles.Application.Queries.GetProfile;
using AuctionServer.Modules.Profiles.Domain.Entities;
using AuctionServer.Modules.Profiles.Domain.Enums;
using AuctionServer.Modules.Profiles.Domain.Exceptions;
using AuctionServer.Modules.Profiles.Tests.Application.Fakes;

namespace AuctionServer.Modules.Profiles.Tests.Application;

public class GetProfileQueryHandlerTests
{
    private readonly InMemoryProfilesRepository _repository = new();
    private readonly UserProfile _owner;
    private readonly Guid _viewerId = Guid.NewGuid();

    public GetProfileQueryHandlerTests()
    {
        _owner = _repository.AddNewProfile("owner");
        _owner.ApplyLevel(7);
        _owner.SetAvatar("image/png", "0123456789abcdef0123", DateTime.UtcNow);
        _owner.ReplaceSocialLinks([
            (SocialPlatform.GitHub, "https://github.com/owner"),
            (SocialPlatform.Twitch, "https://twitch.tv/owner")
        ]);
        _repository.AcceptedFriendRows.Add(new FriendEntry(Guid.NewGuid(), "friend"));
    }

    private Task<ProfileDto> QueryAsync(Guid viewerId) =>
        new GetProfileQueryHandler(_repository)
            .Handle(new GetProfileQuery(_owner.UserId, viewerId), CancellationToken.None);

    private void Befriend(Guid viewerId, bool accept)
    {
        var friendship = Friendship.Create(viewerId, _owner.UserId, DateTime.UtcNow);
        if (accept) friendship.Accept(_owner.UserId);
        _repository.Friendships.Add(friendship);
    }

    private static void AssertRestricted(ProfileDto dto)
    {
        Assert.True(dto.IsPrivate);
        Assert.Null(dto.Level);
        Assert.Null(dto.MemberSince);
        Assert.Empty(dto.Friends);
        Assert.Empty(dto.SocialLinks);
        Assert.Equal($"/api/profiles/{dto.UserId}/avatar?v=0123456789ab", dto.AvatarUrl);
    }

    [Fact]
    public async Task Handle_WhenProfileIsPublic_ShouldExposeFullProfileToAnyone()
    {
        var dto = await QueryAsync(_viewerId);

        Assert.False(dto.IsPrivate);
        Assert.Equal(7, dto.Level);
        Assert.Equal(_owner.CreatedOn, dto.MemberSince);
        Assert.Equal("friend", Assert.Single(dto.Friends).Username);
        Assert.Equal([SocialPlatform.Twitch, SocialPlatform.GitHub], dto.SocialLinks.Select(l => l.Platform));
    }

    [Fact]
    public async Task Handle_WhenProfileIsPrivateAndViewerIsStranger_ShouldHideEverythingButNameAndAvatar()
    {
        _owner.SetPrivacy(true);

        var dto = await QueryAsync(_viewerId);

        Assert.Equal("owner", dto.Username);
        AssertRestricted(dto);
    }

    [Fact]
    public async Task Handle_WhenProfileIsPrivateAndFriendRequestIsOnlyPending_ShouldStayRestricted()
    {
        _owner.SetPrivacy(true);
        Befriend(_viewerId, accept: false);

        AssertRestricted(await QueryAsync(_viewerId));
    }

    [Fact]
    public async Task Handle_WhenProfileIsPrivateAndViewerIsAcceptedFriend_ShouldExposeFullProfile()
    {
        _owner.SetPrivacy(true);
        Befriend(_viewerId, accept: true);

        var dto = await QueryAsync(_viewerId);

        Assert.True(dto.IsPrivate);
        Assert.Equal(7, dto.Level);
        Assert.Equal(2, dto.SocialLinks.Count);
    }

    [Fact]
    public async Task Handle_WhenProfileIsPrivateAndViewerIsOwner_ShouldExposeFullProfile()
    {
        _owner.SetPrivacy(true);

        var dto = await QueryAsync(_owner.UserId);

        Assert.Equal(7, dto.Level);
        Assert.Single(dto.Friends);
    }

    [Fact]
    public async Task Handle_WhenProfileHasNoAvatar_ShouldReturnNullAvatarUrl()
    {
        var bare = _repository.AddNewProfile("bare");

        var dto = await new GetProfileQueryHandler(_repository)
            .Handle(new GetProfileQuery(bare.UserId, _viewerId), CancellationToken.None);

        Assert.Null(dto.AvatarUrl);
    }

    [Fact]
    public async Task Handle_WhenProfileDoesNotExist_ShouldThrowNotFound()
    {
        await Assert.ThrowsAsync<ProfilesExceptions.ProfileNotFoundException>(() =>
            new GetProfileQueryHandler(_repository)
                .Handle(new GetProfileQuery(Guid.NewGuid(), _viewerId), CancellationToken.None));
    }
}
