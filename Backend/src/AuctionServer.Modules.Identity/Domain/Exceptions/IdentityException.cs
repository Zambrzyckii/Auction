using AuctionServer.Shared.Integration.Exceptions;

namespace AuctionServer.Modules.Identity.Domain.Exceptions;

public static class IdentityException
{
    public class InvalidCredentialsException(string message) : AppException(message, 400);
    public class EmailAlreadyTakenException() : AppException("This email is taken", 409);
    public class UsernameAlreadyTakenException() : AppException("This username is taken", 409);
    public class InvalidRefreshTokenException() : AppException("Invalid refresh token", 400);
    public class UserDirectoryUnavailableException() : AppException("Registration is temporarily unavailable", 503);
    public class SessionIssuerUnavailableException() : AppException("Login is temporarily unavailable", 503);
}