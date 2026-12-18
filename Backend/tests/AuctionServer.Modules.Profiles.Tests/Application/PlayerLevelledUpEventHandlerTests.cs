using AuctionServer.Modules.Profiles.Application.Handlers;
using AuctionServer.Modules.Profiles.Domain.Exceptions;
using AuctionServer.Modules.Profiles.Tests.Application.Fakes;
using AuctionServer.Shared.Integration.Events.Players;

namespace AuctionServer.Modules.Profiles.Tests.Application;

public class PlayerLevelledUpEventHandlerTests
{
    private readonly InMemoryProfilesRepository _repository = new();

    [Fact]
    public async Task Handle_ShouldRaiseProfileLevel()
    {
        var profile = _repository.AddNewProfile();

        await new PlayerLevelledUpEventHandler(_repository).Handle(
            new PlayerLevelledUpEvent(Guid.NewGuid(), profile.UserId, 0, 3, 90m), CancellationToken.None);

        Assert.Equal(3, profile.Level);
    }

    [Fact]
    public async Task Handle_WhenEventsArriveOutOfOrder_ShouldNotLowerLevel()
    {
        var profile = _repository.AddNewProfile();
        var handler = new PlayerLevelledUpEventHandler(_repository);

        await handler.Handle(
            new PlayerLevelledUpEvent(Guid.NewGuid(), profile.UserId, 2, 5, 250m), CancellationToken.None);
        await handler.Handle(
            new PlayerLevelledUpEvent(Guid.NewGuid(), profile.UserId, 0, 2, 40m), CancellationToken.None);

        Assert.Equal(5, profile.Level);
    }

    [Fact]
    public async Task Handle_WhenProfileDoesNotExist_ShouldThrowAndNotRecordTheEvent()
    {
        var eventId = Guid.NewGuid();

        await Assert.ThrowsAsync<ProfilesExceptions.ProfileNotFoundException>(() =>
            new PlayerLevelledUpEventHandler(_repository).Handle(
                new PlayerLevelledUpEvent(eventId, Guid.NewGuid(), 0, 1, 10m), CancellationToken.None));

        Assert.DoesNotContain(eventId, _repository.AppliedEventIds);
    }
}
