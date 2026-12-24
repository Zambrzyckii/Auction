using System.Text.Json;
using AuctionServer.Modules.Identity.Application.Commands.Register;
using AuctionServer.Modules.Identity.Domain.Entities;
using AuctionServer.Modules.Identity.Domain.Exceptions;
using AuctionServer.Modules.Identity.Infrastructure.UserDirectory;
using AuctionServer.Shared.Integration.Events.Users;

namespace AuctionServer.Modules.Identity.Tests.Application;

public class RegisterCommandHandlerTests
{
    private const string Password = "Password123!";

    private static RegisterCommand CreateCommand(string email = "new@test.com", string username = "new-player") =>
        new(email, Password, username, "Jan", "Kowalski", new DateOnly(2000, 1, 1));

    private static User ExistingUser(string email = "taken@test.com", string username = "taken-name") =>
        new(email, "fake-hash", username, "Anna", "Nowak", new DateOnly(1999, 5, 5));

    [Fact]
    public async Task Handle_WhenEmailAndUsernameAreFree_ShouldStoreUserWithHashedPassword()
    {
        var repository = new InMemoryAuthRepository();

        await new RegisterCommandHandler(repository, new NoOpUserDirectory()).Handle(CreateCommand(), CancellationToken.None);

        var user = Assert.Single(repository.Users);
        Assert.Equal(Role.User, user.UserRoles);
        Assert.NotEqual(Password, user.PasswordHash);
        Assert.True(BCrypt.Net.BCrypt.Verify(Password, user.PasswordHash));
    }

    [Fact]
    public async Task Handle_WhenEmailAndUsernameAreFree_ShouldQueueUserRegisteredEventSharingTheOutboxId()
    {
        var repository = new InMemoryAuthRepository();

        await new RegisterCommandHandler(repository, new NoOpUserDirectory()).Handle(CreateCommand(), CancellationToken.None);

        var user = Assert.Single(repository.Users);
        var message = Assert.Single(repository.Outbox);
        var registered = JsonSerializer.Deserialize<UserRegisteredEvent>(message.Content)!;
        Assert.Equal(nameof(UserRegisteredEvent), message.Type);
        Assert.Equal(message.Id, registered.EventId);
        Assert.Equal(user.PublicUserId, registered.PublicUserId);
        Assert.Equal(user.Email, registered.Email);
        Assert.Equal(user.Username, registered.Username);
    }

    [Fact]
    public async Task Handle_WhenEmailIsTaken_ShouldThrowAndStoreNothing()
    {
        var repository = new InMemoryAuthRepository { Users = { ExistingUser() } };

        await Assert.ThrowsAsync<IdentityException.EmailAlreadyTakenException>(
            () => new RegisterCommandHandler(repository, new NoOpUserDirectory()).Handle(CreateCommand(email: "taken@test.com"), CancellationToken.None));

        Assert.Single(repository.Users);
        Assert.Empty(repository.Outbox);
    }

    [Fact]
    public async Task Handle_WhenUsernameIsTaken_ShouldThrowAndStoreNothing()
    {
        var repository = new InMemoryAuthRepository { Users = { ExistingUser() } };

        await Assert.ThrowsAsync<IdentityException.UsernameAlreadyTakenException>(
            () => new RegisterCommandHandler(repository, new NoOpUserDirectory()).Handle(CreateCommand(username: "taken-name"), CancellationToken.None));

        Assert.Single(repository.Users);
        Assert.Empty(repository.Outbox);
    }

    [Fact]
    public async Task Handle_WhenBothEmailAndUsernameAreTaken_ShouldReportTheEmailFirst()
    {
        var repository = new InMemoryAuthRepository { Users = { ExistingUser() } };

        await Assert.ThrowsAsync<IdentityException.EmailAlreadyTakenException>(
            () => new RegisterCommandHandler(repository, new NoOpUserDirectory()).Handle(
                CreateCommand(email: "taken@test.com", username: "taken-name"), CancellationToken.None));
    }

    [Fact]
    public async Task Handle_WhenEmailHasUpperCase_ShouldStoreItLowerCasedInBothStores()
    {
        var repository = new InMemoryAuthRepository();
        var directory = new RecordingUserDirectory();
        var handler = new RegisterCommandHandler(repository, directory);

        await handler.Handle(CreateCommand(email: "New.Player@Test.com"), CancellationToken.None);

        var user = Assert.Single(repository.Users);
        var created = Assert.Single(directory.Created);
        var registered = JsonSerializer.Deserialize<UserRegisteredEvent>(Assert.Single(repository.Outbox).Content)!;
        Assert.Equal("new.player@test.com", user.Email);
        Assert.Equal("new.player@test.com", created.User.Email);
        Assert.Equal("new.player@test.com", registered.Email);
    }

    [Fact]
    public async Task Handle_WhenRegistrationSucceeds_ShouldCreateTheStoredUserInTheDirectoryWithTheTypedPassword()
    {
        var repository = new InMemoryAuthRepository();
        var directory = new RecordingUserDirectory();
        var handler = new RegisterCommandHandler(repository, directory);

        await handler.Handle(CreateCommand(), CancellationToken.None);

        var user = Assert.Single(repository.Users);
        var created = Assert.Single(directory.Created);
        Assert.Same(user, created.User);
        Assert.Equal(Password, created.Password);
        Assert.Empty(directory.Deleted);
    }

    [Fact]
    public async Task Handle_WhenEmailDiffersOnlyByCase_ShouldThrowBeforeTouchingTheDirectory()
    {
        var repository = new InMemoryAuthRepository { Users = { ExistingUser(email: "Taken@Test.com") } };
        var directory = new RecordingUserDirectory();
        var handler = new RegisterCommandHandler(repository, directory);

        await Assert.ThrowsAsync<IdentityException.EmailAlreadyTakenException>(
            () => handler.Handle(CreateCommand(email: "taken@test.com"), CancellationToken.None));

        Assert.Empty(directory.Created);
    }

    [Fact]
    public async Task Handle_WhenUsernameIsTaken_ShouldThrowBeforeTouchingTheDirectory()
    {
        var repository = new InMemoryAuthRepository { Users = { ExistingUser() } };
        var directory = new RecordingUserDirectory();
        var handler = new RegisterCommandHandler(repository, directory);

        await Assert.ThrowsAsync<IdentityException.UsernameAlreadyTakenException>(
            () => handler.Handle(CreateCommand(username: "taken-name"), CancellationToken.None));

        Assert.Empty(directory.Created);
    }

    [Fact]
    public async Task Handle_WhenDirectoryReportsTheEmailAsTaken_ShouldThrowAndStoreNothing()
    {
        var repository = new InMemoryAuthRepository();
        var directory = new RecordingUserDirectory { CreateFailure = new IdentityException.EmailAlreadyTakenException() };
        var handler = new RegisterCommandHandler(repository, directory);

        await Assert.ThrowsAsync<IdentityException.EmailAlreadyTakenException>(
            () => handler.Handle(CreateCommand(), CancellationToken.None));

        Assert.Empty(repository.Users);
        Assert.Empty(repository.Outbox);
    }

    [Fact]
    public async Task Handle_WhenDirectoryIsUnavailable_ShouldStoreNothingAndRemoveTheAccountItMayHaveLeft()
    {
        var repository = new InMemoryAuthRepository();
        var directory = new RecordingUserDirectory { CreateFailure = new IdentityException.UserDirectoryUnavailableException() };
        var handler = new RegisterCommandHandler(repository, directory);

        await Assert.ThrowsAsync<IdentityException.UserDirectoryUnavailableException>(
            () => handler.Handle(CreateCommand(), CancellationToken.None));

        Assert.Empty(repository.Users);
        Assert.Empty(repository.Outbox);
        Assert.Single(directory.Deleted);
    }

    [Fact]
    public async Task Handle_WhenLocalSaveFails_ShouldDeleteTheDirectoryUserAndRethrow()
    {
        var repository = new InMemoryAuthRepository { SaveFailure = new IdentityException.UsernameAlreadyTakenException() };
        var directory = new RecordingUserDirectory();
        var handler = new RegisterCommandHandler(repository, directory);

        await Assert.ThrowsAsync<IdentityException.UsernameAlreadyTakenException>(
            () => handler.Handle(CreateCommand(), CancellationToken.None));

        var created = Assert.Single(directory.Created);
        Assert.Equal(created.User.PublicUserId, Assert.Single(directory.Deleted));
    }

    [Fact]
    public async Task Handle_WhenRemovingTheDirectoryUserFails_ShouldRethrowTheSaveFailure()
    {
        var repository = new InMemoryAuthRepository { SaveFailure = new IdentityException.UsernameAlreadyTakenException() };
        var directory = new RecordingUserDirectory { DeleteFailure = new IdentityException.UserDirectoryUnavailableException() };
        var handler = new RegisterCommandHandler(repository, directory);

        await Assert.ThrowsAsync<IdentityException.UsernameAlreadyTakenException>(
            () => handler.Handle(CreateCommand(), CancellationToken.None));

        Assert.Single(directory.Deleted);
    }
}
