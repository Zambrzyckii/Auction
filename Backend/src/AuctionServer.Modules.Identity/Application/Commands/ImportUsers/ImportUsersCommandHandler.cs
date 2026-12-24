using AuctionServer.Modules.Identity.Application.Interfaces;
using AuctionServer.Modules.Identity.Domain.Exceptions;
using BCrypt.Net;
using MediatR;

namespace AuctionServer.Modules.Identity.Application.Commands.ImportUsers;

public sealed class ImportUsersCommandHandler(IAuthRepository repository, IUserDirectory directory)
    : IRequestHandler<ImportUsersCommand, UserImportReportDto>
{
    public async Task<UserImportReportDto> Handle(ImportUsersCommand request, CancellationToken cancellationToken)
    {
        var users = await repository.GetUsersReadOnlyAsync(cancellationToken);
        var imported = 0;
        var alreadyPresent = 0;
        var conflicting = new List<Guid>();
        var rejected = new List<Guid>();

        foreach (var user in users)
        {
            try
            {
                var isInDirectory = await directory.UserExistsAsync(user.PublicUserId, cancellationToken);
                if (isInDirectory)
                {
                    alreadyPresent++;
                    continue;
                }

                await directory.ImportUserAsync(user, cancellationToken);
                imported++;
            }
            catch (IdentityException.EmailAlreadyTakenException)
            {
                conflicting.Add(user.PublicUserId);
            }
            catch (Exception exception) when (exception is HashInformationException or HttpRequestException)
            {
                rejected.Add(user.PublicUserId);
            }
        }

        return new UserImportReportDto(imported, alreadyPresent, conflicting, rejected);
    }
}
