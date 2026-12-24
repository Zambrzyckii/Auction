using AuctionServer.Modules.Identity.Application.Interfaces;
using AuctionServer.Modules.Identity.Domain.Entities;
using AuctionServer.Shared.Infrastructure.Outbox;

namespace AuctionServer.Modules.Identity.Tests.Application;

public sealed class InMemoryAuthRepository : IAuthRepository
{
    public List<User> Users { get; } = [];
    public List<OutboxMessage> Outbox { get; } = [];
    public Exception? SaveFailure { get; init; }

    public Task<User?> GetUserByEmailAsync(string email, CancellationToken token) =>
        Task.FromResult(Users
            .Where(u => string.Equals(u.Email, email, StringComparison.OrdinalIgnoreCase))
            .OrderByDescending(u => u.Email == email)
            .FirstOrDefault());

    public Task<List<User>> GetUsersReadOnlyAsync(CancellationToken token) => Task.FromResult(Users.ToList());

    public Task<bool> DoesUserWithThisEmailExists(string email, CancellationToken token) =>
        Task.FromResult(Users.Any(u => string.Equals(u.Email, email, StringComparison.OrdinalIgnoreCase)));

    public Task<bool> DoesUserWithThisUsernameExists(string username, CancellationToken token) =>
        Task.FromResult(Users.Any(u => u.Username == username));

    public Task AddUserWithOutboxAsync(User user, OutboxMessage message, CancellationToken token)
    {
        if (SaveFailure is not null) return Task.FromException(SaveFailure);

        Users.Add(user);
        Outbox.Add(message);
        return Task.CompletedTask;
    }
}
