using AuctionServer.Modules.Identity.Domain.Entities;
using AuctionServer.Modules.Identity.Domain.Exceptions;
using AuctionServer.Shared.Infrastructure.Outbox;
using AuctionServer.Modules.Identity.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace AuctionServer.Modules.Identity.Tests.IntegrationTests;

[Collection(IdentityIntegrationCollection.Name)]
public class AuthRepositoryTests(IdentityPostgresFixture fixture)
{
    private static User CreateUser(string email, string? username = null) =>
        new(
            email,
            "hash",
            username ?? IdentityPostgresFixture.UniqueUsername(),
            "Jan",
            "Kowalski",
            new DateOnly(2000, 1, 1));

    private static OutboxMessage CreateOutboxMessage() =>
        new() { Id = Guid.NewGuid(), Type = "UserRegisteredEvent", Content = "{}" };

    [Fact]
    public async Task AddUserWithOutboxAsync_ShouldPersistUserAndOutboxRowTogether()
    {
        var email = IdentityPostgresFixture.UniqueEmail();
        var message = CreateOutboxMessage();

        await using (var context = fixture.CreateContext())
        {
            var repository = new AuthRepository(context);
            await repository.AddUserWithOutboxAsync(CreateUser(email), message, CancellationToken.None);
        }

        await using var verifyContext = fixture.CreateContext();
        Assert.True(await verifyContext.Users.AnyAsync(u => u.Email == email));
        Assert.True(await verifyContext.OutboxMessages.AnyAsync(m => m.Id == message.Id));
    }

    [Fact]
    public async Task AddUserWithOutboxAsync_WhenEmailIsTaken_ShouldThrowAndPersistNothing()
    {
        var email = IdentityPostgresFixture.UniqueEmail();
        await fixture.SeedUserAsync(email);
        var message = CreateOutboxMessage();

        await using (var context = fixture.CreateContext())
        {
            var repository = new AuthRepository(context);
            await Assert.ThrowsAsync<IdentityException.EmailAlreadyTakenException>(
                () => repository.AddUserWithOutboxAsync(CreateUser(email), message, CancellationToken.None));
        }

        await using var verifyContext = fixture.CreateContext();
        Assert.Equal(1, await verifyContext.Users.CountAsync(u => u.Email == email));
        Assert.False(await verifyContext.OutboxMessages.AnyAsync(m => m.Id == message.Id));
    }

    [Fact]
    public async Task AddUserWithOutboxAsync_WhenUsernameIsTaken_ShouldThrowAndPersistNothing()
    {
        var username = IdentityPostgresFixture.UniqueUsername();
        await fixture.SeedUserAsync(IdentityPostgresFixture.UniqueEmail(), username);
        var email = IdentityPostgresFixture.UniqueEmail();
        var message = CreateOutboxMessage();

        await using (var context = fixture.CreateContext())
        {
            var repository = new AuthRepository(context);
            await Assert.ThrowsAsync<IdentityException.UsernameAlreadyTakenException>(
                () => repository.AddUserWithOutboxAsync(CreateUser(email, username), message, CancellationToken.None));
        }

        await using var verifyContext = fixture.CreateContext();
        Assert.Equal(0, await verifyContext.Users.CountAsync(u => u.Email == email));
        Assert.False(await verifyContext.OutboxMessages.AnyAsync(m => m.Id == message.Id));
    }

    [Fact]
    public async Task GetUserByEmailAsync_WhenUserExists_ShouldReturnUser()
    {
        var seeded = await fixture.SeedUserAsync(IdentityPostgresFixture.UniqueEmail());

        await using var context = fixture.CreateContext();
        var repository = new AuthRepository(context);
        var user = await repository.GetUserByEmailAsync(seeded.Email, CancellationToken.None);

        Assert.NotNull(user);
        Assert.Equal(seeded.PublicUserId, user.PublicUserId);
    }

    [Fact]
    public async Task GetUserByEmailAsync_WhenCaseDiffers_ShouldReturnUser()
    {
        var seeded = await fixture.SeedUserAsync(IdentityPostgresFixture.UniqueEmail());

        await using var context = fixture.CreateContext();
        var repository = new AuthRepository(context);
        var user = await repository.GetUserByEmailAsync(seeded.Email.ToUpperInvariant(), CancellationToken.None);

        Assert.NotNull(user);
        Assert.Equal(seeded.PublicUserId, user.PublicUserId);
    }

    [Fact]
    public async Task GetUserByEmailAsync_WhenTwoUsersDifferOnlyByCase_ShouldReturnTheExactMatch()
    {
        var lower = await fixture.SeedUserAsync(IdentityPostgresFixture.UniqueEmail());
        var upper = await fixture.SeedUserAsync(lower.Email.ToUpperInvariant());

        await using var context = fixture.CreateContext();
        var repository = new AuthRepository(context);
        var foundLower = await repository.GetUserByEmailAsync(lower.Email, CancellationToken.None);
        var foundUpper = await repository.GetUserByEmailAsync(upper.Email, CancellationToken.None);

        Assert.Equal(lower.PublicUserId, foundLower?.PublicUserId);
        Assert.Equal(upper.PublicUserId, foundUpper?.PublicUserId);
    }

    [Fact]
    public async Task GetUsersReadOnlyAsync_WhenUsersAreStored_ShouldReturnThemInStoredOrder()
    {
        var first = await fixture.SeedUserAsync(IdentityPostgresFixture.UniqueEmail());
        var second = await fixture.SeedUserAsync(IdentityPostgresFixture.UniqueEmail());

        await using var context = fixture.CreateContext();
        var repository = new AuthRepository(context);
        var users = await repository.GetUsersReadOnlyAsync(CancellationToken.None);

        var publicUserIds = users.Select(u => u.PublicUserId).ToList();
        Assert.True(publicUserIds.IndexOf(first.PublicUserId) >= 0);
        Assert.True(publicUserIds.IndexOf(first.PublicUserId) < publicUserIds.IndexOf(second.PublicUserId));
        Assert.Empty(context.ChangeTracker.Entries());
    }

    [Fact]
    public async Task GetUserByEmailAsync_WhenUserDoesNotExist_ShouldReturnNull()
    {
        await using var context = fixture.CreateContext();
        var repository = new AuthRepository(context);

        var user = await repository.GetUserByEmailAsync(IdentityPostgresFixture.UniqueEmail(), CancellationToken.None);

        Assert.Null(user);
    }

    [Fact]
    public async Task GetUserByEmailAsync_WhenUserIsSoftDeleted_ShouldReturnNull()
    {
        var email = IdentityPostgresFixture.UniqueEmail();
        await using (var seedContext = fixture.CreateContext())
        {
            var user = CreateUser(email);
            user.DeleteThisUser();
            seedContext.Users.Add(user);
            await seedContext.SaveChangesAsync();
        }

        await using var context = fixture.CreateContext();
        var repository = new AuthRepository(context);
        var found = await repository.GetUserByEmailAsync(email, CancellationToken.None);

        Assert.Null(found);
    }

    [Fact]
    public async Task DoesUserWithThisEmailExists_ShouldReflectDatabaseState()
    {
        var email = IdentityPostgresFixture.UniqueEmail();

        await using var context = fixture.CreateContext();
        var repository = new AuthRepository(context);
        Assert.False(await repository.DoesUserWithThisEmailExists(email, CancellationToken.None));

        await fixture.SeedUserAsync(email);
        Assert.True(await repository.DoesUserWithThisEmailExists(email, CancellationToken.None));
    }

    [Fact]
    public async Task DoesUserWithThisEmailExists_WhenCaseDiffers_ShouldReturnTrue()
    {
        var seeded = await fixture.SeedUserAsync(IdentityPostgresFixture.UniqueEmail());

        await using var context = fixture.CreateContext();
        var repository = new AuthRepository(context);

        Assert.True(await repository.DoesUserWithThisEmailExists(seeded.Email.ToUpperInvariant(), CancellationToken.None));
    }
}
