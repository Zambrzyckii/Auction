using AuctionServer.Modules.Identity.Application.Interfaces;
using AuctionServer.Modules.Identity.Domain.Entities;

namespace AuctionServer.Modules.Identity.Infrastructure.UserDirectory;

public sealed class NoOpUserDirectory : IUserDirectory
{
    public Task CreateUserAsync(User user, string password, CancellationToken token) => Task.CompletedTask;

    public Task ImportUserAsync(User user, CancellationToken token) => Task.CompletedTask;

    public Task<bool> UserExistsAsync(Guid publicUserId, CancellationToken token) => Task.FromResult(false);

    public Task DeleteUserAsync(Guid publicUserId, CancellationToken token) => Task.CompletedTask;
}
