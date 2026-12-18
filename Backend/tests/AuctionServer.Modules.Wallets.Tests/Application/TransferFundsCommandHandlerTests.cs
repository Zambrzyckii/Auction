using AuctionServer.Modules.Wallets.Application.Command.TransferFunds;
using AuctionServer.Modules.Wallets.Domain.Exceptions;

namespace AuctionServer.Modules.Wallets.Tests.Application;

public class TransferFundsCommandHandlerTests
{
    private readonly FakeWalletRepository _repository = new();

    private Task HandleAsync(Guid senderId, Guid recipientId, decimal amount) =>
        new TransferFundsCommandHandler(_repository)
            .Handle(new TransferFundsCommand(senderId, recipientId, amount), CancellationToken.None);

    [Fact]
    public async Task Handle_WhenSenderHasFunds_ShouldMoveMoneyAndRecordTransfer()
    {
        var sender = _repository.Seed(500m);
        var recipient = _repository.Seed(50m);

        await HandleAsync(sender.UserId, recipient.UserId, 200m);

        Assert.Equal(300m, sender.AvailableFunds);
        Assert.Equal(250m, recipient.AvailableFunds);
        var transfer = Assert.Single(_repository.SavedTransfers);
        Assert.Equal(sender.UserId, transfer.SenderUserId);
        Assert.Equal(recipient.UserId, transfer.RecipientUserId);
        Assert.Equal(200m, transfer.Amount);
    }

    [Fact]
    public async Task Handle_WhenTransferIsReceived_ShouldNotBuildRecipientTurnover()
    {
        var sender = _repository.Seed(5000m);
        var recipient = _repository.Seed();

        await HandleAsync(sender.UserId, recipient.UserId, 5000m);

        Assert.Equal(0m, recipient.LifetimeTurnover);
        Assert.Equal(0, recipient.RewardedLevel);
    }

    [Fact]
    public async Task Handle_WhenSenderFundsAreInsufficient_ShouldThrowAndNotCreditOrRecord()
    {
        var sender = _repository.Seed(100m);
        var recipient = _repository.Seed();

        await Assert.ThrowsAsync<WalletExceptions.InsufficientFundsException>(
            () => HandleAsync(sender.UserId, recipient.UserId, 100.01m));

        Assert.Equal(0m, recipient.AvailableFunds);
        Assert.Empty(_repository.SavedTransfers);
    }

    [Fact]
    public async Task Handle_WhenSenderFundsAreLocked_ShouldNotTransferThem()
    {
        var sender = _repository.Seed(500m);
        sender.LockFunds(Guid.NewGuid(), 400m);
        var recipient = _repository.Seed();

        await Assert.ThrowsAsync<WalletExceptions.InsufficientFundsException>(
            () => HandleAsync(sender.UserId, recipient.UserId, 200m));

        Assert.Equal(400m, sender.LockedFunds);
        Assert.Empty(_repository.SavedTransfers);
    }

    [Fact]
    public async Task Handle_WhenRecipientHasNoWallet_ShouldThrowAndLeaveSenderUntouched()
    {
        var sender = _repository.Seed(500m);

        await Assert.ThrowsAsync<WalletExceptions.UserWithThisIdDontHaveWallet>(
            () => HandleAsync(sender.UserId, Guid.NewGuid(), 100m));

        Assert.Equal(500m, sender.AvailableFunds);
        Assert.Empty(_repository.SavedTransfers);
    }
}
