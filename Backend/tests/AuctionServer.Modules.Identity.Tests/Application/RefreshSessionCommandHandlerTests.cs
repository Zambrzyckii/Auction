using AuctionServer.Modules.Identity.Application.Commands.RefreshSession;
using AuctionServer.Modules.Identity.Domain.Exceptions;

namespace AuctionServer.Modules.Identity.Tests.Application;

public class RefreshSessionCommandHandlerTests
{
    private static readonly RefreshSessionCommand Command = new("presented-refresh");

    [Fact]
    public async Task Handle_WhenIssuerRenewsTheSession_ShouldReturnRenewedTokens()
    {
        var issuer = new RecordingSessionIssuer();

        var result = await new RefreshSessionCommandHandler(issuer).Handle(Command, CancellationToken.None);

        Assert.Equal(RecordingSessionIssuer.Renewed, result);
        Assert.Equal("presented-refresh", Assert.Single(issuer.Renewals));
    }

    [Fact]
    public async Task Handle_WhenIssuerRefusesTheToken_ShouldPropagateTheRefusal()
    {
        var refusal = new IdentityException.InvalidRefreshTokenException();
        var issuer = new RecordingSessionIssuer { Failure = refusal };

        var thrown = await Assert.ThrowsAsync<IdentityException.InvalidRefreshTokenException>(
            () => new RefreshSessionCommandHandler(issuer).Handle(Command, CancellationToken.None));

        Assert.Same(refusal, thrown);
    }
}
