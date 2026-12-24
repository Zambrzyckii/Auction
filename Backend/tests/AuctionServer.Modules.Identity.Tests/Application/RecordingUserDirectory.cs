using AuctionServer.Modules.Identity.Application.Interfaces;
using AuctionServer.Modules.Identity.Domain.Entities;

namespace AuctionServer.Modules.Identity.Tests.Application;

public sealed class RecordingUserDirectory : IUserDirectory
{
    public List<(User User, string Password)> Created { get; } = [];
    public List<User> Imported { get; } = [];
    public List<Guid> Deleted { get; } = [];
    public Exception? CreateFailure { get; init; }

    public Task CreateUserAsync(User user, string password, CancellationToken token)
    {
        if (CreateFailure is not null) return Task.FromException(CreateFailure);

        Created.Add((user, password));
        return Task.CompletedTask;
    }

    public Task ImportUserAsync(User user, CancellationToken token)
    {
        Imported.Add(user);
        return Task.CompletedTask;
    }

    public Task DeleteUserAsync(Guid publicUserId, CancellationToken token)
    {
        Deleted.Add(publicUserId);
        return Task.CompletedTask;
    }
}
