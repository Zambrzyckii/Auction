using AuctionServer.Modules.Identity.Application.Commands.Login;
using AuctionServer.Modules.Identity.Domain.Exceptions;

namespace AuctionServer.Modules.Identity.Tests.Application;

public class LoginCommandHandlerTests
{
    private static readonly LoginCommand Command = new("user@test.com", "Password123!");

    [Fact]
    public async Task Handle_WhenIssuerAcceptsCredentials_ShouldReturnIssuedTokens()
    {
        var issuer = new RecordingSessionIssuer();

        var result = await new LoginCommandHandler(issuer).Handle(Command, CancellationToken.None);

        Assert.Equal(RecordingSessionIssuer.Issued, result);
        Assert.Equal(("user@test.com", "Password123!"), Assert.Single(issuer.Logins));
    }

    [Fact]
    public async Task Handle_WhenIssuerRefusesCredentials_ShouldPropagateTheRefusal()
    {
        var refusal = new IdentityException.InvalidCredentialsException("Invalid credentials provided");
        var issuer = new RecordingSessionIssuer { Failure = refusal };

        var thrown = await Assert.ThrowsAsync<IdentityException.InvalidCredentialsException>(
            () => new LoginCommandHandler(issuer).Handle(Command, CancellationToken.None));

        Assert.Same(refusal, thrown);
    }
}
