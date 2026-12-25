using AuctionServer.Modules.Identity.Application.Interfaces;
using AuctionServer.Modules.Identity.Application.Tokens;

namespace AuctionServer.Modules.Identity.Tests.Application;

public sealed class RecordingSessionIssuer : ISessionIssuer
{
    public static readonly SessionTokensDto Issued = new("issued-access", "issued-refresh");
    public static readonly SessionTokensDto Renewed = new("renewed-access", "renewed-refresh");

    public List<(string Email, string Password)> Logins { get; } = [];
    public List<string> Renewals { get; } = [];
    public List<string> Revocations { get; } = [];
    public Exception? Failure { get; init; }

    public Task<SessionTokensDto> IssueAsync(string email, string password, CancellationToken token)
    {
        if (Failure is not null) return Task.FromException<SessionTokensDto>(Failure);

        Logins.Add((email, password));
        return Task.FromResult(Issued);
    }

    public Task<SessionTokensDto> RenewAsync(string refreshToken, CancellationToken token)
    {
        if (Failure is not null) return Task.FromException<SessionTokensDto>(Failure);

        Renewals.Add(refreshToken);
        return Task.FromResult(Renewed);
    }

    public Task RevokeAsync(string refreshToken, CancellationToken token)
    {
        Revocations.Add(refreshToken);
        return Task.CompletedTask;
    }
}
