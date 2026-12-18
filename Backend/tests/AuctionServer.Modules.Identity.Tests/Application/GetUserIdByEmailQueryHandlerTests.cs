using AuctionServer.Modules.Identity.Application.Queries.GetUserIdByEmail;
using AuctionServer.Modules.Identity.Domain.Entities;

namespace AuctionServer.Modules.Identity.Tests.Application;

public class GetUserIdByEmailQueryHandlerTests
{
    private static User CreateUser(string email) =>
        new(email, "fake-hash", "username", "Jan", "Kowalski", new DateOnly(2000, 1, 1));

    [Fact]
    public async Task Handle_WhenUserExists_ShouldReturnPublicIdNotInternalId()
    {
        var user = CreateUser("user@test.com");
        var repository = new InMemoryAuthRepository { Users = { user } };

        var result = await new GetUserIdByEmailQueryHandler(repository)
            .Handle(new GetUserIdByEmailQuery("user@test.com"), CancellationToken.None);

        Assert.Equal(user.PublicUserId, result);
    }

    [Fact]
    public async Task Handle_WhenUserDoesNotExist_ShouldReturnNull()
    {
        var repository = new InMemoryAuthRepository { Users = { CreateUser("user@test.com") } };

        var result = await new GetUserIdByEmailQueryHandler(repository)
            .Handle(new GetUserIdByEmailQuery("missing@test.com"), CancellationToken.None);

        Assert.Null(result);
    }
}
