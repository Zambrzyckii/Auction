using AuctionServer.Modules.Identity.Application.Interfaces;
using AuctionServer.Modules.Identity.Domain.Entities;

namespace AuctionServer.Modules.Identity.Tests.Application;

public sealed class RecordingUserDirectory : IUserDirectory
{
    public List<(User User, string Password)> Created { get; } = [];
    public List<User> Imported { get; } = [];
    public List<Guid> Deleted { get; } = [];
    public HashSet<Guid> Existing { get; } = [];
    public Dictionary<Guid, Exception> ImportFailures { get; } = [];
    public Exception? CreateFailure { get; init; }
    public Exception? DeleteFailure { get; init; }

    public Task CreateUserAsync(User user, string password, CancellationToken token)
    {
        if (CreateFailure is not null) return Task.FromException(CreateFailure);

        Created.Add((user, password));
        return Task.CompletedTask;
    }

    public Task ImportUserAsync(User user, CancellationToken token)
    {
        if (ImportFailures.TryGetValue(user.PublicUserId, out var failure)) return Task.FromException(failure);

        Imported.Add(user);
        return Task.CompletedTask;
    }

    public Task<bool> UserExistsAsync(Guid publicUserId, CancellationToken token) =>
        Task.FromResult(Existing.Contains(publicUserId));

    public Task DeleteUserAsync(Guid publicUserId, CancellationToken token)
    {
        Deleted.Add(publicUserId);
        if (DeleteFailure is not null) return Task.FromException(DeleteFailure);

        return Task.CompletedTask;
    }
}
