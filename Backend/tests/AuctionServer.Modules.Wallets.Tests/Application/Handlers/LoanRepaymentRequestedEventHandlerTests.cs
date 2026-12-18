using System.Text.Json;
using AuctionServer.Modules.Wallets.Application.Handlers;
using AuctionServer.Modules.Wallets.Domain.Exceptions;
using AuctionServer.Shared.Integration.Events.Banking;

namespace AuctionServer.Modules.Wallets.Tests.Application.Handlers;

public class LoanRepaymentRequestedEventHandlerTests
{
    private readonly FakeWalletRepository _repository = new();

    private Task HandleAsync(LoanRepaymentRequestedEvent notification) =>
        new LoanRepaymentRequestedEventHandler(_repository).Handle(notification, CancellationToken.None);

    private LoanRepaymentCollectedEvent SingleReply()
    {
        var message = Assert.Single(_repository.Outbox);
        Assert.Equal(nameof(LoanRepaymentCollectedEvent), message.Type);
        return JsonSerializer.Deserialize<LoanRepaymentCollectedEvent>(message.Content)!;
    }

    [Fact]
    public async Task Handle_WhenFundsCoverAmount_ShouldCollectFullAmount()
    {
        var wallet = _repository.Seed(500m);
        var loanId = Guid.NewGuid();

        await HandleAsync(new LoanRepaymentRequestedEvent(Guid.NewGuid(), loanId, wallet.UserId, 300m));

        Assert.Equal(200m, wallet.AvailableFunds);
        var reply = SingleReply();
        Assert.Equal(loanId, reply.PublicLoanId);
        Assert.Equal(300m, reply.AmountCollected);
    }

    [Fact]
    public async Task Handle_WhenFundsAreShort_ShouldCollectOnlyAvailableAndLeaveLockedFunds()
    {
        var wallet = _repository.Seed(500m);
        wallet.LockFunds(Guid.NewGuid(), 400m);

        await HandleAsync(new LoanRepaymentRequestedEvent(Guid.NewGuid(), Guid.NewGuid(), wallet.UserId, 300m));

        Assert.Equal(0m, wallet.AvailableFunds);
        Assert.Equal(400m, wallet.LockedFunds);
        Assert.Equal(100m, SingleReply().AmountCollected);
    }

    [Fact]
    public async Task Handle_WhenNothingIsAvailable_ShouldStillReplyWithZeroCollected()
    {
        var wallet = _repository.Seed();
        var notification = new LoanRepaymentRequestedEvent(Guid.NewGuid(), Guid.NewGuid(), wallet.UserId, 300m);

        await HandleAsync(notification);

        Assert.Equal(0m, SingleReply().AmountCollected);
        Assert.True(_repository.WasProcessed(notification.EventId));
    }

    [Fact]
    public async Task Handle_WhenEventIsDeliveredTwice_ShouldCollectOnce()
    {
        var wallet = _repository.Seed(500m);
        var notification = new LoanRepaymentRequestedEvent(Guid.NewGuid(), Guid.NewGuid(), wallet.UserId, 300m);

        await HandleAsync(notification);
        await HandleAsync(notification);

        Assert.Equal(200m, wallet.AvailableFunds);
        Assert.Single(_repository.Outbox);
    }

    [Fact]
    public async Task Handle_WhenAmountIsNotPositive_ShouldThrowWithoutReply()
    {
        var wallet = _repository.Seed(500m);
        var notification = new LoanRepaymentRequestedEvent(Guid.NewGuid(), Guid.NewGuid(), wallet.UserId, 0m);

        await Assert.ThrowsAsync<WalletExceptions.InvalidAmountException>(() => HandleAsync(notification));

        Assert.Empty(_repository.Outbox);
        Assert.False(_repository.WasProcessed(notification.EventId));
    }
}
