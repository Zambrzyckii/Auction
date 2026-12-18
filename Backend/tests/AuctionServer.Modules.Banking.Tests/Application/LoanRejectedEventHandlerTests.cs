using AuctionServer.Modules.Banking.Application.Handlers;
using AuctionServer.Modules.Banking.Domain.Entities;
using AuctionServer.Modules.Banking.Domain.Enums;
using AuctionServer.Modules.Banking.Domain.Exceptions;
using AuctionServer.Shared.Integration.Events.Banking;

namespace AuctionServer.Modules.Banking.Tests.Application;

public class LoanRejectedEventHandlerTests
{
    private readonly FakeBankingRepository _repository = new();

    private Loan AddPendingLoan()
    {
        var loan = Loan.Create(Guid.NewGuid(), "Quick", 200m, 0.10m, 0.20m, 400m, TimeSpan.FromMinutes(1));
        _repository.Loans.Add(loan);
        return loan;
    }

    [Fact]
    public async Task Handle_ShouldRejectLoanWithEventReason()
    {
        var loan = AddPendingLoan();
        var handler = new LoanRejectedEventHandler(_repository);

        await handler.Handle(new LoanRejectedEvent(Guid.NewGuid(), loan.PublicLoanId, loan.UserId, "Turnover too low"),
            CancellationToken.None);

        Assert.Equal(LoanStatus.Rejected, loan.Status);
        Assert.Equal("Turnover too low", loan.RejectionReason);
    }

    [Fact]
    public async Task Handle_WhenLoanIsAlreadyActive_ShouldThrowAndLeaveLoanActive()
    {
        var loan = AddPendingLoan();
        loan.Approve(DateTime.UtcNow);
        var handler = new LoanRejectedEventHandler(_repository);

        await Assert.ThrowsAsync<BankingExceptions.InvalidLoanStateTransitionException>(() =>
            handler.Handle(new LoanRejectedEvent(Guid.NewGuid(), loan.PublicLoanId, loan.UserId, "Late"),
                CancellationToken.None));

        Assert.Equal(LoanStatus.Active, loan.Status);
        Assert.Null(loan.RejectionReason);
    }

    [Fact]
    public async Task Handle_WhenRedelivered_ShouldNotThrowOnSecondDelivery()
    {
        var loan = AddPendingLoan();
        var handler = new LoanRejectedEventHandler(_repository);
        var notification = new LoanRejectedEvent(Guid.NewGuid(), loan.PublicLoanId, loan.UserId, "Turnover too low");

        await handler.Handle(notification, CancellationToken.None);
        await handler.Handle(notification, CancellationToken.None);

        Assert.Equal(LoanStatus.Rejected, loan.Status);
    }
}
