using AuctionServer.Modules.Identity.Application.Commands.ImportUsers;
using AuctionServer.Modules.Identity.Domain.Entities;
using AuctionServer.Modules.Identity.Domain.Exceptions;

namespace AuctionServer.Modules.Identity.Tests.Application;

public class ImportUsersCommandHandlerTests
{
    private static User StoredUser(string name) =>
        new($"{name}@test.com", "stored-hash", name, "Jan", "Kowalski", new DateOnly(2000, 1, 1));

    private static Task<UserImportReportDto> HandleAsync(InMemoryAuthRepository repository, RecordingUserDirectory directory) =>
        new ImportUsersCommandHandler(repository, directory).Handle(new ImportUsersCommand(), CancellationToken.None);

    [Fact]
    public async Task Handle_WhenNoUserIsStored_ShouldReportNothing()
    {
        var directory = new RecordingUserDirectory();

        var report = await HandleAsync(new InMemoryAuthRepository(), directory);

        Assert.Equal(0, report.Imported);
        Assert.Equal(0, report.AlreadyPresent);
        Assert.Empty(report.Conflicting);
        Assert.Empty(report.Rejected);
        Assert.Empty(directory.Imported);
    }

    [Fact]
    public async Task Handle_WhenUsersAreMissingFromTheDirectory_ShouldImportEachOfThem()
    {
        var first = StoredUser("first");
        var second = StoredUser("second");
        var repository = new InMemoryAuthRepository { Users = { first, second } };
        var directory = new RecordingUserDirectory();

        var report = await HandleAsync(repository, directory);

        Assert.Equal(new[] { first, second }, directory.Imported);
        Assert.Equal(2, report.Imported);
        Assert.Equal(0, report.AlreadyPresent);
    }

    [Fact]
    public async Task Handle_WhenUserIsAlreadyInTheDirectory_ShouldSkipItAndImportTheRest()
    {
        var present = StoredUser("present");
        var missing = StoredUser("missing");
        var repository = new InMemoryAuthRepository { Users = { present, missing } };
        var directory = new RecordingUserDirectory { Existing = { present.PublicUserId } };

        var report = await HandleAsync(repository, directory);

        Assert.Same(missing, Assert.Single(directory.Imported));
        Assert.Equal(1, report.Imported);
        Assert.Equal(1, report.AlreadyPresent);
    }

    [Fact]
    public async Task Handle_WhenEmailBelongsToAnotherDirectoryUser_ShouldReportTheConflictAndImportTheRest()
    {
        var conflicting = StoredUser("conflicting");
        var missing = StoredUser("missing");
        var repository = new InMemoryAuthRepository { Users = { conflicting, missing } };
        var directory = new RecordingUserDirectory
        {
            ImportFailures = { [conflicting.PublicUserId] = new IdentityException.EmailAlreadyTakenException() }
        };

        var report = await HandleAsync(repository, directory);

        Assert.Equal(conflicting.PublicUserId, Assert.Single(report.Conflicting));
        Assert.Empty(report.Rejected);
        Assert.Same(missing, Assert.Single(directory.Imported));
        Assert.Equal(1, report.Imported);
    }

    [Fact]
    public async Task Handle_WhenStoredHashCannotBeRead_ShouldReportTheUserAsRejectedAndImportTheRest()
    {
        var unreadable = StoredUser("unreadable");
        var missing = StoredUser("missing");
        var repository = new InMemoryAuthRepository { Users = { unreadable, missing } };
        var hashFailure = Assert.Throws<BCrypt.Net.HashInformationException>(
            () => BCrypt.Net.BCrypt.InterrogateHash(unreadable.PasswordHash));
        var directory = new RecordingUserDirectory { ImportFailures = { [unreadable.PublicUserId] = hashFailure } };

        var report = await HandleAsync(repository, directory);

        Assert.Equal(unreadable.PublicUserId, Assert.Single(report.Rejected));
        Assert.Empty(report.Conflicting);
        Assert.Same(missing, Assert.Single(directory.Imported));
    }

    [Fact]
    public async Task Handle_WhenDirectoryRefusesAUser_ShouldReportTheUserAsRejectedAndImportTheRest()
    {
        var refused = StoredUser("refused");
        var missing = StoredUser("missing");
        var repository = new InMemoryAuthRepository { Users = { refused, missing } };
        var directory = new RecordingUserDirectory
        {
            ImportFailures = { [refused.PublicUserId] = new HttpRequestException("Response status code does not indicate success: 400") }
        };

        var report = await HandleAsync(repository, directory);

        Assert.Equal(refused.PublicUserId, Assert.Single(report.Rejected));
        Assert.Same(missing, Assert.Single(directory.Imported));
    }

    [Fact]
    public async Task Handle_WhenDirectoryRefusesTheLookupOfAUser_ShouldReportTheUserAsRejectedAndImportTheRest()
    {
        var refused = StoredUser("refused");
        var missing = StoredUser("missing");
        var repository = new InMemoryAuthRepository { Users = { refused, missing } };
        var directory = new RecordingUserDirectory
        {
            LookupFailures = { [refused.PublicUserId] = new HttpRequestException("Keycloak answered 500") }
        };

        var report = await HandleAsync(repository, directory);

        Assert.Equal(refused.PublicUserId, Assert.Single(report.Rejected));
        Assert.Empty(report.Conflicting);
        Assert.Same(missing, Assert.Single(directory.Imported));
        Assert.Equal(1, report.Imported);
    }

    [Fact]
    public async Task Handle_WhenDirectoryIsUnavailable_ShouldStopAtThatUser()
    {
        var first = StoredUser("first");
        var unreachable = StoredUser("unreachable");
        var never = StoredUser("never");
        var repository = new InMemoryAuthRepository { Users = { first, unreachable, never } };
        var directory = new RecordingUserDirectory
        {
            ImportFailures = { [unreachable.PublicUserId] = new IdentityException.UserDirectoryUnavailableException() }
        };

        await Assert.ThrowsAsync<IdentityException.UserDirectoryUnavailableException>(() => HandleAsync(repository, directory));

        Assert.Same(first, Assert.Single(directory.Imported));
    }
}
