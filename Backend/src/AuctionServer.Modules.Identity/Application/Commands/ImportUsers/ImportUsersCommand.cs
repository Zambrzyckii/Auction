using MediatR;

namespace AuctionServer.Modules.Identity.Application.Commands.ImportUsers;

public record ImportUsersCommand : IRequest<UserImportReportDto>;
