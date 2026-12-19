using AuctionServer.Modules.Auctions.Domain.Entities;
using FluentValidation;

namespace AuctionServer.Modules.Auctions.Application.Commands.CreateAuction;

public sealed class CreateAuctionCommandValidator : AbstractValidator<CreateAuctionCommand>
{
    public CreateAuctionCommandValidator()
    {
        RuleFor(x => x.SellerId).NotEmpty();
        RuleFor(x => x.ItemId).NotEmpty();
        RuleFor(x => x.StartingPrice).GreaterThan(0);
        RuleFor(x => x.EndsOn).GreaterThanOrEqualTo(_ => DateTimeOffset.UtcNow + Auction.MinimumDuration).LessThan(_ => DateTimeOffset.UtcNow.AddDays(30));
    }
}