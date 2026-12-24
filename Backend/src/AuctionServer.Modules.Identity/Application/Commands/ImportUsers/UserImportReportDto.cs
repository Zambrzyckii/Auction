namespace AuctionServer.Modules.Identity.Application.Commands.ImportUsers;

public sealed record UserImportReportDto(int Imported, int AlreadyPresent, List<Guid> Conflicting, List<Guid> Rejected);
