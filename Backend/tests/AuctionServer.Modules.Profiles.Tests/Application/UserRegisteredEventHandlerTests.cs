using AuctionServer.Modules.Profiles.Application.Handlers;
using AuctionServer.Modules.Profiles.Tests.Application.Fakes;
using AuctionServer.Shared.Integration.Events.Users;

namespace AuctionServer.Modules.Profiles.Tests.Application;

public class UserRegisteredEventHandlerTests
{
    private readonly InMemoryProfilesRepository _repository = new();

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    public async Task Handle_WhenUsernameIsBlank_ShouldFallBackToPlayer(string? username)
    {
        var userId = Guid.NewGuid();

        await new UserRegisteredEventHandler(_repository).Handle(
            new UserRegisteredEvent(Guid.NewGuid(), userId, "player@example.com", username), CancellationToken.None);

        var profile = Assert.Single(_repository.Profiles);
        Assert.Equal(userId, profile.UserId);
        Assert.Equal("Player", profile.Username);
        Assert.Equal(0, profile.Level);
    }

    [Fact]
    public async Task Handle_WhenEventIsReplayed_ShouldCreateProfileOnce()
    {
        var handler = new UserRegisteredEventHandler(_repository);
        var message = new UserRegisteredEvent(Guid.NewGuid(), Guid.NewGuid(), "player@example.com", "player-one");

        await handler.Handle(message, CancellationToken.None);
        await handler.Handle(message, CancellationToken.None);

        Assert.Single(_repository.Profiles);
    }
}
