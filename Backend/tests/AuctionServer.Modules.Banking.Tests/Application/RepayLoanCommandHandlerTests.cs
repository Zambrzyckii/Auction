using System.Text.Json;
using AuctionServer.Modules.Banking.Application.Command.RepayLoan;
using AuctionServer.Modules.Banking.Domain.Entities;
using AuctionServer.Modules.Banking.Domain.Enums;
using AuctionServer.Modules.Banking.Domain.Exceptions;
using AuctionServer.Shared.Integration.Events.Banking;

namespace AuctionServer.Modules.Banking.Tests.Application;

public class RepayLoanCommandHandlerTests
{
    private readonly FakeBankingRepository _repository = new();

    private Loan AddLoan(bool approved = true, bool overdue = false)
    {
        var loan = Loan.Create(Guid.NewGuid(), "Quick", 200m, 0.10m, 0.20m, 400m, TimeSpan.FromMinutes(1));
        if (approved) loan.Approve(DateTime.UtcNow);
        if (overdue)
        {
            var dueOn = loan.DueOn!.Value;
            loan.RequestCollection(dueOn);
            loan.ApplyCollection(100m, dueOn);
        }
        _repository.Loans.Add(loan);
        return loan;
    }

    private Task HandleAsync(Guid userId, Guid publicLoanId) =>
        new RepayLoanCommandHandler(_repository).Handle(new RepayLoanCommand(userId, publicLoanId), CancellationToken.None);

    [Fact]
    public async Task Handle_ShouldRequestCollectionAndEmitEventWithFullOutstanding()
    {
        var loan = AddLoan();

        await HandleAsync(loan.UserId, loan.PublicLoanId);

        Assert.Equal(LoanStatus.CollectionPending, loan.Status);
        var message = Assert.Single(_repository.Outbox);
        Assert.Equal(nameof(LoanRepaymentRequestedEvent), message.Type);
        var requested = JsonSerializer.Deserialize<LoanRepaymentRequestedEvent>(message.Content);
        Assert.NotNull(requested);
        Assert.Equal(message.Id, requested.EventId);
        Assert.Equal(loan.PublicLoanId, requested.PublicLoanId);
        Assert.Equal(loan.UserId, requested.UserId);
        Assert.Equal(220m, requested.Amount);
    }

    [Fact]
    public async Task Handle_WhenLoanIsOverdue_ShouldRequestOutstandingIncludingPenalty()
    {
        var loan = AddLoan(overdue: true);

        await HandleAsync(loan.UserId, loan.PublicLoanId);

        var message = Assert.Single(_repository.Outbox);
        var requested = JsonSerializer.Deserialize<LoanRepaymentRequestedEvent>(message.Content);
        Assert.NotNull(requested);
        Assert.Equal(144m, requested.Amount);
    }

    [Fact]
    public async Task Handle_WhenLoanBelongsToSomeoneElse_ShouldThrowNotFoundWithoutSideEffects()
    {
        var loan = AddLoan();

        await Assert.ThrowsAsync<BankingExceptions.LoanNotFoundException>(() =>
            HandleAsync(Guid.NewGuid(), loan.PublicLoanId));

        Assert.Equal(LoanStatus.Active, loan.Status);
        Assert.Empty(_repository.Outbox);
    }

    [Fact]
    public async Task Handle_WithUnknownLoan_ShouldThrowNotFound()
    {
        await Assert.ThrowsAsync<BankingExceptions.LoanNotFoundException>(() =>
            HandleAsync(Guid.NewGuid(), Guid.NewGuid()));

        Assert.Empty(_repository.Outbox);
    }

    [Fact]
    public async Task Handle_WhenCollectionAlreadyPending_ShouldThrowAndNotEmitSecondRequest()
    {
        var loan = AddLoan();
        await HandleAsync(loan.UserId, loan.PublicLoanId);

        await Assert.ThrowsAsync<BankingExceptions.LoanCollectionInProgressException>(() =>
            HandleAsync(loan.UserId, loan.PublicLoanId));

        Assert.Single(_repository.Outbox);
    }

    [Fact]
    public async Task Handle_WhenLoanStillPendingApproval_ShouldThrowInvalidTransitionWithoutEvent()
    {
        var loan = AddLoan(approved: false);

        await Assert.ThrowsAsync<BankingExceptions.InvalidLoanStateTransitionException>(() =>
            HandleAsync(loan.UserId, loan.PublicLoanId));

        Assert.Equal(LoanStatus.PendingApproval, loan.Status);
        Assert.Empty(_repository.Outbox);
    }
}
