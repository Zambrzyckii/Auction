using AuctionServer.Modules.Identity.Application.Interfaces;
using AuctionServer.Modules.Identity.Domain.Entities;
using AuctionServer.Modules.Identity.Domain.Exceptions;
using AuctionServer.Shared.Infrastructure.Outbox;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace AuctionServer.Modules.Identity.Infrastructure.Persistence;

public class AuthRepository(IdentityDbContext context) : IAuthRepository
{
    public async Task<User?> GetUserByEmailAsync(string email, CancellationToken token)
    {
        var lowered = email.ToLowerInvariant();
        return await context.Users
            .Where(u => u.Email.ToLower() == lowered)
            .OrderByDescending(u => u.Email == email)
            .FirstOrDefaultAsync(token);
    }

    public async Task<List<User>> GetUsersReadOnlyAsync(CancellationToken token)
    {
        return await context.Users.AsNoTracking().OrderBy(u => u.Id).ToListAsync(token);
    }

    public async Task<bool> DoesUserWithThisEmailExists(string email, CancellationToken token)
    {
        var lowered = email.ToLowerInvariant();
        return await context.Users.AnyAsync(u => u.Email.ToLower() == lowered, token);
    }

    public async Task<bool> DoesUserWithThisUsernameExists(string username, CancellationToken token)
    {
        return await context.Users.AnyAsync(u => u.Username == username, token);
    }

    public async Task AddUserWithOutboxAsync(User user, OutboxMessage message, CancellationToken token)
    {
        context.Users.Add(user);
        context.OutboxMessages.Add(message);
        try
        {
            await context.SaveChangesAsync(token);
        }
        catch (DbUpdateException e)
            when (e.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation } violation)
        {
            if (violation.ConstraintName?.Contains("Username", StringComparison.Ordinal) == true)
                throw new IdentityException.UsernameAlreadyTakenException();
            throw new IdentityException.EmailAlreadyTakenException();
        }
    }
}