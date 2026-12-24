using System.Text.Json;
using AuctionServer.Modules.Identity.Application.Commands.RegisterBot;
using AuctionServer.Modules.Identity.Domain.Entities;
using AuctionServer.Modules.Identity.Domain.Exceptions;
using AuctionServer.Modules.Identity.Infrastructure.UserDirectory;
using AuctionServer.Shared.Integration.Events.Users;

namespace AuctionServer.Modules.Identity.Tests.Application;

public class RegisterBotCommandHandlerTests
{
    private const string Password = "Password123!";

    private static RegisterBotCommand CreateCommand(string email = "bot@test.com", string username = "bot-one") =>
        new(email, Password, username, "Bot", "One", new DateOnly(2000, 1, 1));

    private static User ExistingUser() =>
        new("taken@test.com", "fake-hash", "taken-name", "Anna", "Nowak", new DateOnly(1999, 5, 5));

    private static User StoredUser(Role role, string password = Password)
    {
        var passwordHash = BCrypt.Net.BCrypt.HashPassword(password, workFactor: 4);
        var user = new User("bot@test.com", passwordHash, "bot-zero", "Bot", "Zero", new DateOnly(2000, 1, 1));
        user.ChangeRole(role);
        return user;
    }

    [Fact]
    public async Task Handle_WhenEmailAndUsernameAreFree_ShouldStoreBotAndReturnItsPublicId()
    {
        var repository = new InMemoryAuthRepository();

        var id = await new RegisterBotCommandHandler(repository, new NoOpUserDirectory()).Handle(CreateCommand(), CancellationToken.None);

        var bot = Assert.Single(repository.Users);
        Assert.Equal(bot.PublicUserId, id);
        Assert.Equal(Role.Bot, bot.UserRoles);
        Assert.True(BCrypt.Net.BCrypt.Verify(Password, bot.PasswordHash));
    }

    [Fact]
    public async Task Handle_WhenEmailAndUsernameAreFree_ShouldQueueUserRegisteredEventForTheBot()
    {
        var repository = new InMemoryAuthRepository();

        var id = await new RegisterBotCommandHandler(repository, new NoOpUserDirectory()).Handle(CreateCommand(), CancellationToken.None);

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
            () => new RegisterBotCommandHandler(repository, new NoOpUserDirectory()).Handle(CreateCommand(email: "taken@test.com"), CancellationToken.None));

        Assert.Single(repository.Users);
        Assert.Empty(repository.Outbox);
    }

    [Fact]
    public async Task Handle_WhenUsernameIsTaken_ShouldThrowAndStoreNothing()
    {
        var repository = new InMemoryAuthRepository { Users = { ExistingUser() } };

        await Assert.ThrowsAsync<IdentityException.UsernameAlreadyTakenException>(
            () => new RegisterBotCommandHandler(repository, new NoOpUserDirectory()).Handle(CreateCommand(username: "taken-name"), CancellationToken.None));

        Assert.Single(repository.Users);
        Assert.Empty(repository.Outbox);
    }

    [Fact]
    public async Task Handle_WhenBotIsNew_ShouldCreateTheStoredBotInTheDirectoryWithTheTypedPassword()
    {
        var repository = new InMemoryAuthRepository();
        var directory = new RecordingUserDirectory();
        var handler = new RegisterBotCommandHandler(repository, directory);

        await handler.Handle(CreateCommand(email: "New.Bot@Test.com"), CancellationToken.None);

        var bot = Assert.Single(repository.Users);
        var created = Assert.Single(directory.Created);
        Assert.Same(bot, created.User);
        Assert.Equal("new.bot@test.com", created.User.Email);
        Assert.Equal(Role.Bot, created.User.UserRoles);
        Assert.Equal(Password, created.Password);
    }

    [Fact]
    public async Task Handle_WhenBotExistsOnlyLocally_ShouldCreateItInTheDirectoryAndAnswerEmailTaken()
    {
        var storedBot = StoredUser(Role.Bot);
        var repository = new InMemoryAuthRepository { Users = { storedBot } };
        var directory = new RecordingUserDirectory();
        var handler = new RegisterBotCommandHandler(repository, directory);

        await Assert.ThrowsAsync<IdentityException.EmailAlreadyTakenException>(
            () => handler.Handle(CreateCommand(), CancellationToken.None));

        var created = Assert.Single(directory.Created);
        Assert.Same(storedBot, created.User);
        Assert.Equal(Password, created.Password);
        Assert.Single(repository.Users);
        Assert.Empty(repository.Outbox);
    }

    [Fact]
    public async Task Handle_WhenBotExistsInBothStores_ShouldAnswerEmailTaken()
    {
        var repository = new InMemoryAuthRepository { Users = { StoredUser(Role.Bot) } };
        var directory = new RecordingUserDirectory { CreateFailure = new IdentityException.EmailAlreadyTakenException() };
        var handler = new RegisterBotCommandHandler(repository, directory);

        await Assert.ThrowsAsync<IdentityException.EmailAlreadyTakenException>(
            () => handler.Handle(CreateCommand(), CancellationToken.None));

        Assert.Single(repository.Users);
        Assert.Empty(directory.Deleted);
    }

    [Fact]
    public async Task Handle_WhenPasswordDoesNotMatchTheStoredBot_ShouldNotTouchTheDirectory()
    {
        var repository = new InMemoryAuthRepository { Users = { StoredUser(Role.Bot, password: "Another123!") } };
        var directory = new RecordingUserDirectory();
        var handler = new RegisterBotCommandHandler(repository, directory);

        await Assert.ThrowsAsync<IdentityException.EmailAlreadyTakenException>(
            () => handler.Handle(CreateCommand(), CancellationToken.None));

        Assert.Empty(directory.Created);
    }

    [Theory]
    [InlineData(Role.User)]
    [InlineData(Role.Admin)]
    public async Task Handle_WhenEmailBelongsToAnotherRole_ShouldNotTouchTheDirectory(Role role)
    {
        var repository = new InMemoryAuthRepository { Users = { StoredUser(role) } };
        var directory = new RecordingUserDirectory();
        var handler = new RegisterBotCommandHandler(repository, directory);

        await Assert.ThrowsAsync<IdentityException.EmailAlreadyTakenException>(
            () => handler.Handle(CreateCommand(), CancellationToken.None));

        Assert.Empty(directory.Created);
    }

    [Fact]
    public async Task Handle_WhenDirectoryIsUnavailableForAStoredBot_ShouldReportItAsUnavailable()
    {
        var repository = new InMemoryAuthRepository { Users = { StoredUser(Role.Bot) } };
        var directory = new RecordingUserDirectory { CreateFailure = new IdentityException.UserDirectoryUnavailableException() };
        var handler = new RegisterBotCommandHandler(repository, directory);

        await Assert.ThrowsAsync<IdentityException.UserDirectoryUnavailableException>(
            () => handler.Handle(CreateCommand(), CancellationToken.None));
    }

    [Fact]
    public async Task Handle_WhenUsernameIsTaken_ShouldThrowBeforeTouchingTheDirectory()
    {
        var repository = new InMemoryAuthRepository { Users = { ExistingUser() } };
        var directory = new RecordingUserDirectory();
        var handler = new RegisterBotCommandHandler(repository, directory);

        await Assert.ThrowsAsync<IdentityException.UsernameAlreadyTakenException>(
            () => handler.Handle(CreateCommand(username: "taken-name"), CancellationToken.None));

        Assert.Empty(directory.Created);
    }

    [Fact]
    public async Task Handle_WhenLocalSaveFails_ShouldDeleteTheDirectoryUserAndRethrow()
    {
        var repository = new InMemoryAuthRepository { SaveFailure = new IdentityException.UsernameAlreadyTakenException() };
        var directory = new RecordingUserDirectory();
        var handler = new RegisterBotCommandHandler(repository, directory);

        await Assert.ThrowsAsync<IdentityException.UsernameAlreadyTakenException>(
            () => handler.Handle(CreateCommand(), CancellationToken.None));

        var created = Assert.Single(directory.Created);
        Assert.Equal(created.User.PublicUserId, Assert.Single(directory.Deleted));
    }

    [Fact]
    public async Task Handle_WhenDirectoryIsUnavailableForANewBot_ShouldStoreNothingAndRemoveTheAccountItMayHaveLeft()
    {
        var repository = new InMemoryAuthRepository();
        var directory = new RecordingUserDirectory { CreateFailure = new IdentityException.UserDirectoryUnavailableException() };
        var handler = new RegisterBotCommandHandler(repository, directory);

        await Assert.ThrowsAsync<IdentityException.UserDirectoryUnavailableException>(
            () => handler.Handle(CreateCommand(), CancellationToken.None));

        Assert.Empty(repository.Users);
        Assert.Empty(repository.Outbox);
        Assert.Single(directory.Deleted);
    }

    [Fact]
    public async Task Handle_WhenRemovingTheDirectoryUserFails_ShouldRethrowTheSaveFailure()
    {
        var repository = new InMemoryAuthRepository { SaveFailure = new IdentityException.UsernameAlreadyTakenException() };
        var directory = new RecordingUserDirectory { DeleteFailure = new IdentityException.UserDirectoryUnavailableException() };
        var handler = new RegisterBotCommandHandler(repository, directory);

        await Assert.ThrowsAsync<IdentityException.UsernameAlreadyTakenException>(
            () => handler.Handle(CreateCommand(), CancellationToken.None));

        Assert.Single(directory.Deleted);
    }
}
