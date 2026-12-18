using AuctionServer.Modules.Identity.Domain.Entities;

namespace AuctionServer.Modules.Identity.Tests.Domain.Entities;

public class UserTests
{
    private static User CreateUser() =>
        new("user@test.com", "hash", "username", "Jan", "Kowalski", new DateOnly(2000, 1, 1));

    [Fact]
    public void Constructor_ShouldStartWithUserRoleAndNotDeleted()
    {
        var user = CreateUser();

        Assert.Equal(Role.User, user.UserRoles);
        Assert.False(user.IsDeleted);
        Assert.NotEqual(Guid.Empty, user.PublicUserId);
    }

    [Fact]
    public void DeleteThisUser_ShouldMarkAsDeleted()
    {
        var user = CreateUser();

        user.DeleteThisUser();

        Assert.True(user.IsDeleted);
    }

    [Fact]
    public void UpdateCredentials_ShouldAssignEachArgumentToItsOwnField()
    {
        var user = CreateUser();

        user.UpdateCredentials("new-username", "Nowak", "Anna");

        Assert.Equal("new-username", user.Username);
        Assert.Equal("Nowak", user.Surname);
        Assert.Equal("Anna", user.Name);
        Assert.Equal("user@test.com", user.Email);
    }

    [Fact]
    public void ChangeEmail_ShouldNotTouchThePasswordHash()
    {
        var user = CreateUser();

        user.ChangeEmail("other@test.com");

        Assert.Equal("other@test.com", user.Email);
        Assert.Equal("hash", user.PasswordHash);
    }

    [Fact]
    public void ChangePassword_ShouldReplaceOnlyThePasswordHash()
    {
        var user = CreateUser();

        user.ChangePassword("new-hash");

        Assert.Equal("new-hash", user.PasswordHash);
        Assert.Equal("user@test.com", user.Email);
    }

    [Fact]
    public void Constructor_ShouldGiveEveryUserADistinctPublicId()
    {
        Assert.NotEqual(CreateUser().PublicUserId, CreateUser().PublicUserId);
    }

    [Fact]
    public void ChangeRole_ShouldUpdateUserRoles()
    {
        var user = CreateUser();

        user.ChangeRole(Role.Bot);

        Assert.Equal(Role.Bot, user.UserRoles);
    }
}
