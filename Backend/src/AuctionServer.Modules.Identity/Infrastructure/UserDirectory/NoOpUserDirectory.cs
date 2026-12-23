using AuctionServer.Modules.Identity.Application.Interfaces;

namespace AuctionServer.Modules.Identity.Infrastructure.UserDirectory;

public sealed class NoOpUserDirectory : IUserDirectory
{
    public Task CreateUserAsync(DirectoryUser user, string password, CancellationToken token) => Task.CompletedTask;

    public Task DeleteUserAsync(Guid publicUserId, CancellationToken token) => Task.CompletedTask;
}
