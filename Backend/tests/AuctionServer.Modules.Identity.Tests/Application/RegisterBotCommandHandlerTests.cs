using System.Text.Json;
using AuctionServer.Modules.Identity.Application.Commands.RegisterBot;
using AuctionServer.Modules.Identity.Domain.Entities;
using AuctionServer.Modules.Identity.Domain.Exceptions;
using AuctionServer.Shared.Integration.Events.Users;

namespace AuctionServer.Modules.Identity.Tests.Application;

public class RegisterBotCommandHandlerTests
{
    private const string Password = "Password123!";

    private static RegisterBotCommand CreateCommand(string email = "bot@test.com", string username = "bot-one") =>
        new(email, Password, username, "Bot", "One", new DateOnly(2000, 1, 1));

    private static User ExistingUser() =>
        new("taken@test.com", "fake-hash", "taken-name", "Anna", "Nowak", new DateOnly(1999, 5, 5));

    [Fact]
    public async Task Handle_WhenEmailAndUsernameAreFree_ShouldStoreBotAndReturnItsPublicId()
    {
        var repository = new InMemoryAuthRepository();

        var id = await new RegisterBotCommandHandler(repository).Handle(CreateCommand(), CancellationToken.None);

        var bot = Assert.Single(repository.Users);
        Assert.Equal(bot.PublicUserId, id);
        Assert.Equal(Role.Bot, bot.UserRoles);
        Assert.True(BCrypt.Net.BCrypt.Verify(Password, bot.PasswordHash));
    }

    [Fact]
    public async Task Handle_WhenEmailAndUsernameAreFree_ShouldQueueUserRegisteredEventForTheBot()
    {
        var repository = new InMemoryAuthRepository();

        var id = await new RegisterBotCommandHandler(repository).Handle(CreateCommand(), CancellationToken.None);

        var message = Assert.Single(repository.Outbox);
        var registered = JsonSerializer.Deserialize<UserRegisteredEvent>(message.Content)!;
        Assert.Equal(message.Id, registered.EventId);
        Assert.Equal(id, registered.PublicUserId);
        Assert.Equal("bot-one", registered.Username);
    }

    [Fact]
    public async Task Handle_WhenEmailIsTaken_ShouldThrowAndStoreNothing()
    {
        var repository = new InMemoryAuthRepository { Users = { ExistingUser() } };

        await Assert.ThrowsAsync<IdentityException.EmailAlreadyTakenException>(
            () => new RegisterBotCommandHandler(repository).Handle(CreateCommand(email: "taken@test.com"), CancellationToken.None));

        Assert.Single(repository.Users);
        Assert.Empty(repository.Outbox);
    }

    [Fact]
    public async Task Handle_WhenUsernameIsTaken_ShouldThrowAndStoreNothing()
    {
        var repository = new InMemoryAuthRepository { Users = { ExistingUser() } };

        await Assert.ThrowsAsync<IdentityException.UsernameAlreadyTakenException>(
            () => new RegisterBotCommandHandler(repository).Handle(CreateCommand(username: "taken-name"), CancellationToken.None));

        Assert.Single(repository.Users);
        Assert.Empty(repository.Outbox);
    }
}
