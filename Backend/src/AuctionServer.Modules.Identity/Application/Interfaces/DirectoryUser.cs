using AuctionServer.Modules.Identity.Domain.Entities;

namespace AuctionServer.Modules.Identity.Application.Interfaces;

public sealed record DirectoryUser(Guid PublicUserId, string Email, Role Role);
