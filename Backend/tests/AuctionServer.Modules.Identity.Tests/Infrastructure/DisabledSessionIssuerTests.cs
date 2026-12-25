using AuctionServer.Modules.Identity.Domain.Exceptions;
using AuctionServer.Modules.Identity.Infrastructure.SessionIssuer;

namespace AuctionServer.Modules.Identity.Tests.Infrastructure;

public class DisabledSessionIssuerTests
{
    private readonly DisabledSessionIssuer _issuer = new();

    [Fact]
    public async Task IssueAsync_WhenCalled_ShouldReportTheIssuerUnavailable()
    {
        var thrown = await Assert.ThrowsAsync<IdentityException.SessionIssuerUnavailableException>(
            async () => await _issuer.IssueAsync("user@test.com", "Password123!", CancellationToken.None));

        Assert.Equal(503, thrown.StatusCode);
    }

    [Fact]
    public async Task RenewAsync_WhenCalled_ShouldReportTheIssuerUnavailable()
    {
        var thrown = await Assert.ThrowsAsync<IdentityException.SessionIssuerUnavailableException>(
            async () => await _issuer.RenewAsync("presented-refresh", CancellationToken.None));

        Assert.Equal(503, thrown.StatusCode);
    }

    [Fact]
    public void RevokeAsync_WhenCalled_ShouldComplete()
    {
        var revocation = _issuer.RevokeAsync("presented-refresh", CancellationToken.None);

        Assert.True(revocation.IsCompletedSuccessfully);
    }
}
