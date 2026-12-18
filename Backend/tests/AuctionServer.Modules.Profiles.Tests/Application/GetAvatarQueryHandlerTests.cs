using AuctionServer.Modules.Profiles.Application.Queries.GetAvatar;
using AuctionServer.Modules.Profiles.Domain.Exceptions;
using AuctionServer.Modules.Profiles.Tests.Application.Fakes;
using AuctionServer.Modules.Profiles.Tests.IntegrationTests;

namespace AuctionServer.Modules.Profiles.Tests.Application;

public class GetAvatarQueryHandlerTests
{
    private const string Hash = "0123456789abcdef0123";

    private readonly InMemoryProfilesRepository _repository = new();
    private readonly FakeAvatarStorage _storage = new();
    private readonly Guid _userId;

    public GetAvatarQueryHandlerTests()
    {
        var profile = _repository.AddNewProfile();
        profile.SetAvatar("image/png", Hash, DateTime.UtcNow);
        _userId = profile.UserId;
    }

    private Task<AvatarStreamDto> QueryAsync(string? ifNoneMatch, Guid? userId = null) =>
        new GetAvatarQueryHandler(_repository, _storage)
            .Handle(new GetAvatarQuery(userId ?? _userId, ifNoneMatch), CancellationToken.None);

    [Theory]
    [InlineData("\"0123456789abcdef0123\"")]
    [InlineData("W/\"0123456789abcdef0123\"")]
    [InlineData("0123456789abcdef0123")]
    [InlineData("\"stale\", \"0123456789abcdef0123\"")]
    [InlineData("*")]
    public async Task Handle_WhenIfNoneMatchCarriesCurrentHash_ShouldReturnNotModified(
        string ifNoneMatch)
    {
        await _storage.PutAsync(_userId, [1, 2, 3], "image/png", CancellationToken.None);

        var dto = await QueryAsync(ifNoneMatch);

        Assert.True(dto.NotModified);
        Assert.Null(dto.ContentType);
        Assert.Equal(Hash, dto.Hash);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("\"stale\"")]
    [InlineData("\"0123456789abcdef012\"")]
    [InlineData("\"0123456789ABCDEF0123\"")]
    public async Task Handle_WhenIfNoneMatchDoesNotMatch_ShouldReturnContent(string? ifNoneMatch)
    {
        await _storage.PutAsync(_userId, [1, 2, 3], "image/png", CancellationToken.None);

        var dto = await QueryAsync(ifNoneMatch);

        Assert.False(dto.NotModified);
        Assert.Equal("image/png", dto.ContentType);
        Assert.Equal(Hash, dto.Hash);
    }

    [Fact]
    public async Task Handle_WhenProfileHasNoAvatarHash_ShouldThrowNotFoundEvenWithWildcardMatch()
    {
        var other = _repository.AddNewProfile("no-avatar");

        await Assert.ThrowsAsync<ProfilesExceptions.AvatarNotFoundException>(() => QueryAsync("*", other.UserId));
    }

    [Fact]
    public async Task Handle_WhenObjectIsMissingFromStorage_ShouldThrowNotFound()
    {
        await Assert.ThrowsAsync<ProfilesExceptions.AvatarNotFoundException>(() => QueryAsync(null));
    }
}
