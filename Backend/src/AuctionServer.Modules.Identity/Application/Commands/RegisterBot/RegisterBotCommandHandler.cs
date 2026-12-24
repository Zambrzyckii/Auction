using AuctionServer.Modules.Identity.Application.Interfaces;
using AuctionServer.Modules.Identity.Domain.Entities;
using AuctionServer.Modules.Identity.Domain.Exceptions;
using AuctionServer.Shared.Infrastructure.Outbox;
using AuctionServer.Shared.Integration.Events.Users;
using MediatR;

namespace AuctionServer.Modules.Identity.Application.Commands.RegisterBot;

public sealed class RegisterBotCommandHandler(IAuthRepository repository, IUserDirectory directory) : IRequestHandler<RegisterBotCommand, Guid>
{
    public async Task<Guid> Handle(RegisterBotCommand request, CancellationToken cancellationToken)
    {
        var email = request.Email.ToLowerInvariant();

        var existingUser = await repository.GetUserByEmailAsync(email, cancellationToken);
        if (existingUser is not null)
        {
            await RestoreBotInDirectoryAsync(existingUser, request.Password, cancellationToken);
            throw new IdentityException.EmailAlreadyTakenException();
        }

        var isUsernameTaken = await repository.DoesUserWithThisUsernameExists(request.Username, cancellationToken);
        if (isUsernameTaken) throw new IdentityException.UsernameAlreadyTakenException();

        var hashedPassword = BCrypt.Net.BCrypt.HashPassword(request.Password);
        var newUser = new User(email, hashedPassword, request.Username, request.Name, request.Surname, request.Birthday);
        newUser.ChangeRole(Role.Bot);

        var eventId = Guid.NewGuid();
        var registeredEvent = new UserRegisteredEvent(eventId, newUser.PublicUserId, newUser.Email, newUser.Username);
        var outboxMessage = OutboxMessage.From(registeredEvent);

        try
        {
            await directory.CreateUserAsync(newUser, request.Password, cancellationToken);
            await repository.AddUserWithOutboxAsync(newUser, outboxMessage, cancellationToken);
        }
        catch
        {
            await RemoveFromDirectoryAsync(newUser.PublicUserId);
            throw;
        }

        return newUser.PublicUserId;
    }

    private async Task RestoreBotInDirectoryAsync(User existingUser, string password, CancellationToken cancellationToken)
    {
        if (existingUser.UserRoles != Role.Bot) return;

        var isPasswordValid = BCrypt.Net.BCrypt.Verify(password, existingUser.PasswordHash);
        if (!isPasswordValid) return;

        try
        {
            await directory.CreateUserAsync(existingUser, password, cancellationToken);
        }
        catch (IdentityException.EmailAlreadyTakenException)
        {

        }
    }

    private async Task RemoveFromDirectoryAsync(Guid publicUserId)
    {
        try
        {
            await directory.DeleteUserAsync(publicUserId, CancellationToken.None);
        }
        catch (Exception)
        {

        }
    }
}
