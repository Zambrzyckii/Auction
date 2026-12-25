using AuctionServer.Modules.Identity.Application.Interfaces;
using AuctionServer.Modules.Identity.Application.Tokens;
using MediatR;

namespace AuctionServer.Modules.Identity.Application.Commands.Login;

public sealed class LoginCommandHandler(ISessionIssuer sessionIssuer) : IRequestHandler<LoginCommand, SessionTokensDto>
{
    public async Task<SessionTokensDto> Handle(LoginCommand request, CancellationToken cancellationToken)
    {
        return await sessionIssuer.IssueAsync(request.Email, request.Password, cancellationToken);
    }
}
