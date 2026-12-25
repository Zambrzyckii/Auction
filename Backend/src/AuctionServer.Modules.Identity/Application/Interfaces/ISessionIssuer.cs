using AuctionServer.Modules.Identity.Application.Tokens;

namespace AuctionServer.Modules.Identity.Application.Interfaces;

public interface ISessionIssuer
{
    public Task<SessionTokensDto> IssueAsync(string email, string password, CancellationToken token);
    public Task<SessionTokensDto> RenewAsync(string refreshToken, CancellationToken token);
    public Task RevokeAsync(string refreshToken, CancellationToken token);
}
