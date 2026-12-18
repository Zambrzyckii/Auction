using AuctionServer.Modules.Identity.Application.Commands.Logout;
using AuctionServer.Modules.Identity.Application.Tokens;
using AuctionServer.Modules.Identity.Domain.Entities;

namespace AuctionServer.Modules.Identity.Tests.Application;

public class LogoutCommandHandlerTests
{
    private static readonly DateTime Now = DateTime.UtcNow;

    private static (FakeRefreshTokenRepository Store, RefreshToken Stored, string Raw) Seed(
        DateTime createdOn, Guid? familyId = null)
    {
        var store = new FakeRefreshTokenRepository();
        var raw = RefreshTokenSecret.Generate();
        var stored = RefreshToken.Issue(1, familyId ?? Guid.NewGuid(), RefreshTokenSecret.Hash(raw), createdOn);
        store.Stored.Add(stored);
        return (store, stored, raw);
    }

    [Fact]
    public async Task Handle_WhenTokenIsActive_ShouldRevokeItAndSave()
    {
        var (store, stored, raw) = Seed(Now.AddDays(-1));

        await new LogoutCommandHandler(store).Handle(new LogoutCommand(raw), CancellationToken.None);

        Assert.NotNull(stored.RevokedOn);
        Assert.Equal(1, store.SaveCount);
    }

    [Fact]
    public async Task Handle_WhenTokenIsUnknown_ShouldDoNothing()
    {
        var (store, stored, _) = Seed(Now.AddDays(-1));

        await new LogoutCommandHandler(store).Handle(new LogoutCommand("unknown"), CancellationToken.None);

        Assert.Null(stored.RevokedOn);
        Assert.Equal(0, store.SaveCount);
    }

    [Fact]
    public async Task Handle_WhenTokenIsExpired_ShouldNotRevokeOrSave()
    {
        var (store, stored, raw) = Seed(Now.AddDays(-8));

        await new LogoutCommandHandler(store).Handle(new LogoutCommand(raw), CancellationToken.None);

        Assert.Null(stored.RevokedOn);
        Assert.Equal(0, store.SaveCount);
    }

    [Fact]
    public async Task Handle_WhenTokenIsAlreadyRevoked_ShouldKeepFirstRevocationAndNotSave()
    {
        var (store, stored, raw) = Seed(Now.AddDays(-1));
        var revokedOn = Now.AddHours(-2);
        stored.Revoke(revokedOn);

        await new LogoutCommandHandler(store).Handle(new LogoutCommand(raw), CancellationToken.None);

        Assert.Equal(revokedOn, stored.RevokedOn);
        Assert.Equal(0, store.SaveCount);
        Assert.Empty(store.RevokedFamilies);
    }

    [Fact]
    public async Task Handle_WhenTokenHasSiblingsInItsFamily_ShouldRevokeOnlyThePresentedToken()
    {
        var familyId = Guid.NewGuid();
        var (store, stored, raw) = Seed(Now.AddDays(-1), familyId);
        var sibling = RefreshToken.Issue(1, familyId, RefreshTokenSecret.Hash("sibling"), Now.AddHours(-1));
        store.Stored.Add(sibling);

        await new LogoutCommandHandler(store).Handle(new LogoutCommand(raw), CancellationToken.None);

        Assert.NotNull(stored.RevokedOn);
        Assert.Null(sibling.RevokedOn);
        Assert.Empty(store.RevokedFamilies);
    }
}
