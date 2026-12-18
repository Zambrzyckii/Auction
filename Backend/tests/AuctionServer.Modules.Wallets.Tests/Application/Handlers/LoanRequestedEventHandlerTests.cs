using System.Text.Json;
using AuctionServer.Modules.Wallets.Application.Handlers;
using AuctionServer.Shared.Integration.Events.Banking;

namespace AuctionServer.Modules.Wallets.Tests.Application.Handlers;

public class LoanRequestedEventHandlerTests
{
    private readonly FakeWalletRepository _repository = new();

    private Task HandleAsync(LoanRequestedEvent notification) =>
        new LoanRequestedEventHandler(_repository).Handle(notification, CancellationToken.None);

    [Fact]
    public async Task Handle_WhenTurnoverMeetsRequirement_ShouldDisburseAndReplyApproved()
    {
        var wallet = _repository.Seed();
        wallet.AddFunds(400m);
        var loanId = Guid.NewGuid();

        await HandleAsync(new LoanRequestedEvent(Guid.NewGuid(), loanId, wallet.UserId, 200m, 400m));

        Assert.Equal(600m, wallet.AvailableFunds);
        Assert.Equal(600m, wallet.LifetimeTurnover);
        var message = Assert.Single(_repository.Outbox);
        Assert.Equal(nameof(LoanApprovedEvent), message.Type);
        Assert.Equal(loanId, JsonSerializer.Deserialize<LoanApprovedEvent>(message.Content)!.PublicLoanId);
    }

    [Fact]
    public async Task Handle_WhenTurnoverIsBelowRequirement_ShouldReplyRejectedWithoutCredit()
    {
        var wallet = _repository.Seed();
        wallet.AddFunds(399m);

        await HandleAsync(new LoanRequestedEvent(Guid.NewGuid(), Guid.NewGuid(), wallet.UserId, 200m, 400m));

        Assert.Equal(399m, wallet.AvailableFunds);
        var message = Assert.Single(_repository.Outbox);
        Assert.Equal(nameof(LoanRejectedEvent), message.Type);
        var reply = JsonSerializer.Deserialize<LoanRejectedEvent>(message.Content)!;
        Assert.Equal("Lifetime turnover 399 is below the required 400", reply.Reason);
    }

    [Fact]
    public async Task Handle_WhenEventIsDeliveredTwice_ShouldDisburseOnce()
    {
        var wallet = _repository.Seed();
        var notification = new LoanRequestedEvent(Guid.NewGuid(), Guid.NewGuid(), wallet.UserId, 200m, 0m);

        await HandleAsync(notification);
        await HandleAsync(notification);

        Assert.Equal(200m, wallet.AvailableFunds);
        Assert.Single(_repository.Outbox);
    }
}
