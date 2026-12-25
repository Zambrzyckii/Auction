using AuctionServer.Modules.Identity.Application.Commands.Logout;

namespace AuctionServer.Modules.Identity.Tests.Application;

public class LogoutCommandHandlerTests
{
    [Fact]
    public async Task Handle_WhenCalled_ShouldRevokeThePresentedToken()
    {
        var issuer = new RecordingSessionIssuer();

        await new LogoutCommandHandler(issuer).Handle(new LogoutCommand("presented-refresh"), CancellationToken.None);

        Assert.Equal("presented-refresh", Assert.Single(issuer.Revocations));
    }
}
