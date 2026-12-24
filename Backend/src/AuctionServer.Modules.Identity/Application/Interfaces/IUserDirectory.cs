using AuctionServer.Modules.Identity.Domain.Entities;

namespace AuctionServer.Modules.Identity.Application.Interfaces;

public interface IUserDirectory
{
    public Task CreateUserAsync(User user, string password, CancellationToken token);
    public Task ImportUserAsync(User user, CancellationToken token);
    public Task<bool> UserExistsAsync(Guid publicUserId, CancellationToken token);
    public Task DeleteUserAsync(Guid publicUserId, CancellationToken token);
}
