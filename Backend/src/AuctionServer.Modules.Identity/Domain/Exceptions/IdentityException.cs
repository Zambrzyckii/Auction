using AuctionServer.Shared.Integration.Exceptions;

namespace AuctionServer.Modules.Identity.Domain.Exceptions;

public static class IdentityException
{
    public class EmailAlreadyTakenException() : AppException("This email is taken", 409);
    public class UsernameAlreadyTakenException() : AppException("This username is taken", 409);
    public class UserDirectoryUnavailableException() : AppException("Registration is temporarily unavailable", 503);
}