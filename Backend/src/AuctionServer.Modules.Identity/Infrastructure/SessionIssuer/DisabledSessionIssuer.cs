using AuctionServer.Modules.Identity.Application.Interfaces;
using AuctionServer.Modules.Identity.Application.Tokens;
using AuctionServer.Modules.Identity.Domain.Exceptions;

namespace AuctionServer.Modules.Identity.Infrastructure.SessionIssuer;

public sealed class DisabledSessionIssuer : ISessionIssuer
{
    public Task<SessionTokensDto> IssueAsync(string email, string password, CancellationToken token) =>
        throw new IdentityException.SessionIssuerUnavailableException();

    public Task<SessionTokensDto> RenewAsync(string refreshToken, CancellationToken token) =>
        throw new IdentityException.SessionIssuerUnavailableException();

    public Task RevokeAsync(string refreshToken, CancellationToken token) => Task.CompletedTask;
}
