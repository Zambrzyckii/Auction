using AuctionServer.Modules.Identity.Application.Interfaces;
using AuctionServer.Modules.Identity.Application.Tokens;
using MediatR;

namespace AuctionServer.Modules.Identity.Application.Commands.RefreshSession;

public sealed class RefreshSessionCommandHandler(ISessionIssuer sessionIssuer)
    : IRequestHandler<RefreshSessionCommand, SessionTokensDto>
{
    public async Task<SessionTokensDto> Handle(RefreshSessionCommand request, CancellationToken cancellationToken)
    {
        return await sessionIssuer.RenewAsync(request.RefreshToken, cancellationToken);
    }
}
