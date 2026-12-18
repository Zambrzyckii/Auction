using AuctionServer.Modules.Banking.Application.Handlers;
using AuctionServer.Modules.Banking.Domain.Entities;
using AuctionServer.Modules.Banking.Domain.Enums;
using AuctionServer.Modules.Banking.Domain.Exceptions;
using AuctionServer.Shared.Integration.Events.Banking;

namespace AuctionServer.Modules.Banking.Tests.Application;

public class LoanRepaymentCollectedEventHandlerTests
{
    private readonly FakeBankingRepository _repository = new();

    private Loan AddPendingLoan()
    {
        var loan = Loan.Create(Guid.NewGuid(), "Quick", 200m, 0.10m, 0.20m, 400m, TimeSpan.FromMinutes(1));
        _repository.Loans.Add(loan);
        return loan;
    }

    private Loan AddCollectionPendingLoan()
    {
        var loan = AddPendingLoan();
        loan.Approve(DateTime.UtcNow);
        loan.RequestCollection(DateTime.UtcNow);
        return loan;
    }

    [Fact]
    public async Task Handle_FullAmount_ShouldRepayLoan()
    {
        var loan = AddCollectionPendingLoan();
        var handler = new LoanRepaymentCollectedEventHandler(_repository);

        await handler.Handle(new LoanRepaymentCollectedEvent(Guid.NewGuid(), loan.PublicLoanId, loan.UserId, 220m),
            CancellationToken.None);

        Assert.Equal(LoanStatus.Repaid, loan.Status);
        Assert.NotNull(loan.RepaidOn);
        Assert.Equal(0m, loan.Outstanding);
    }

    [Fact]
    public async Task Handle_PartialBeforeDue_ShouldReturnToActive()
    {
        var loan = AddCollectionPendingLoan();
        var handler = new LoanRepaymentCollectedEventHandler(_repository);

        await handler.Handle(new LoanRepaymentCollectedEvent(Guid.NewGuid(), loan.PublicLoanId, loan.UserId, 100m),
            CancellationToken.None);

        Assert.Equal(LoanStatus.Active, loan.Status);
        Assert.Equal(120m, loan.Outstanding);
    }

    [Fact]
    public async Task Handle_AboveOutstanding_ShouldThrowAndKeepCollectionPending()
    {
        var loan = AddCollectionPendingLoan();
        var handler = new LoanRepaymentCollectedEventHandler(_repository);

        await Assert.ThrowsAsync<BankingExceptions.InvalidCollectionAmountException>(() =>
            handler.Handle(new LoanRepaymentCollectedEvent(Guid.NewGuid(), loan.PublicLoanId, loan.UserId, 500m),
                CancellationToken.None));

        Assert.Equal(LoanStatus.CollectionPending, loan.Status);
        Assert.Equal(0m, loan.AmountRepaid);
    }

    [Fact]
    public async Task Handle_WhenRedelivered_ShouldCountAmountOnce()
    {
        var loan = AddCollectionPendingLoan();
        var handler = new LoanRepaymentCollectedEventHandler(_repository);
        var notification = new LoanRepaymentCollectedEvent(Guid.NewGuid(), loan.PublicLoanId, loan.UserId, 100m);

        await handler.Handle(notification, CancellationToken.None);
        await handler.Handle(notification, CancellationToken.None);

        Assert.Equal(100m, loan.AmountRepaid);
    }

    [Fact]
    public async Task Handle_WhenNoCollectionPending_ShouldThrowInvalidTransition()
    {
        var loan = AddPendingLoan();
        loan.Approve(DateTime.UtcNow);
        var handler = new LoanRepaymentCollectedEventHandler(_repository);

        await Assert.ThrowsAsync<BankingExceptions.InvalidLoanStateTransitionException>(() =>
            handler.Handle(new LoanRepaymentCollectedEvent(Guid.NewGuid(), loan.PublicLoanId, loan.UserId, 100m),
                CancellationToken.None));

        Assert.Equal(0m, loan.AmountRepaid);
    }
}
