using AuctionServer.Modules.Identity.Application.Interfaces;
using MediatR;

namespace AuctionServer.Modules.Identity.Application.Commands.Logout;

public sealed class LogoutCommandHandler(ISessionIssuer sessionIssuer) : IRequestHandler<LogoutCommand>
{
    public async Task Handle(LogoutCommand request, CancellationToken cancellationToken)
    {
        await sessionIssuer.RevokeAsync(request.RefreshToken, cancellationToken);
    }
}
