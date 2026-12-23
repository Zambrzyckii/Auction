namespace AuctionServer.Modules.Identity.Application.Interfaces;

public interface IUserDirectory
{
    public Task CreateUserAsync(DirectoryUser user, string password, CancellationToken token);
    public Task DeleteUserAsync(Guid publicUserId, CancellationToken token);
}
