using AuctionServer.Modules.Banking.Application.Handlers;
using AuctionServer.Modules.Banking.Domain.Entities;
using AuctionServer.Modules.Banking.Domain.Enums;
using AuctionServer.Modules.Banking.Domain.Exceptions;
using AuctionServer.Shared.Integration.Events.Banking;

namespace AuctionServer.Modules.Banking.Tests.Application;

public class LoanApprovedEventHandlerTests
{
    private readonly FakeBankingRepository _repository = new();

    private Loan AddPendingLoan()
    {
        var loan = Loan.Create(Guid.NewGuid(), "Quick", 200m, 0.10m, 0.20m, 400m, TimeSpan.FromMinutes(1));
        _repository.Loans.Add(loan);
        return loan;
    }

    [Fact]
    public async Task Handle_ShouldActivateLoanAndSetDueDate()
    {
        var loan = AddPendingLoan();
        var before = DateTime.UtcNow;
        var handler = new LoanApprovedEventHandler(_repository);

        await handler.Handle(new LoanApprovedEvent(Guid.NewGuid(), loan.PublicLoanId, loan.UserId),
            CancellationToken.None);

        Assert.Equal(LoanStatus.Active, loan.Status);
        Assert.True(loan.DueOn >= before + loan.Term);
    }

    [Fact]
    public async Task Handle_WithUnknownLoan_ShouldThrowNotFound()
    {
        var handler = new LoanApprovedEventHandler(_repository);

        await Assert.ThrowsAsync<BankingExceptions.LoanNotFoundException>(() =>
            handler.Handle(new LoanApprovedEvent(Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid()),
                CancellationToken.None));
    }

    [Fact]
    public async Task Handle_WhenRedelivered_ShouldNotMoveDueDate()
    {
        var loan = AddPendingLoan();
        var handler = new LoanApprovedEventHandler(_repository);
        var notification = new LoanApprovedEvent(Guid.NewGuid(), loan.PublicLoanId, loan.UserId);

        await handler.Handle(notification, CancellationToken.None);
        var dueOn = loan.DueOn;
        await handler.Handle(notification, CancellationToken.None);

        Assert.Equal(dueOn, loan.DueOn);
    }
}
