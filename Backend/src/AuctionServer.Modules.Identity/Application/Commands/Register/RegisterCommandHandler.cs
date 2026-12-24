using AuctionServer.Modules.Identity.Application.Interfaces;
using AuctionServer.Modules.Identity.Domain.Entities;
using AuctionServer.Modules.Identity.Domain.Exceptions;
using AuctionServer.Shared.Infrastructure.Outbox;
using AuctionServer.Shared.Integration.Events.Users;
using MediatR;

namespace AuctionServer.Modules.Identity.Application.Commands.Register;

public class RegisterCommandHandler(IAuthRepository repository, IUserDirectory directory) : IRequestHandler<RegisterCommand>
{
    public async Task Handle(RegisterCommand request, CancellationToken cancellationToken)
    {
        var email = request.Email.ToLowerInvariant();

        var isEmailTaken = await repository.DoesUserWithThisEmailExists(email, cancellationToken);
        if (isEmailTaken) throw new IdentityException.EmailAlreadyTakenException();

        var isUsernameTaken = await repository.DoesUserWithThisUsernameExists(request.Username, cancellationToken);
        if (isUsernameTaken) throw new IdentityException.UsernameAlreadyTakenException();

        var hashedPassword = BCrypt.Net.BCrypt.HashPassword(request.Password);
        var newUser = new User(email, hashedPassword, request.Username, request.Name, request.Surname, request.Birthday);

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