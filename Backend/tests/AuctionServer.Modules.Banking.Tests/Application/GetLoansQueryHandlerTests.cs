using AuctionServer.Modules.Banking.Application.Queries.GetLoans;
using AuctionServer.Modules.Banking.Domain.Entities;
using AuctionServer.Modules.Banking.Domain.Enums;

namespace AuctionServer.Modules.Banking.Tests.Application;

public class GetLoansQueryHandlerTests
{
    private readonly FakeBankingRepository _repository = new();

    private Loan AddLoan(Guid userId)
    {
        var loan = Loan.Create(userId, "Quick", 200m, 0.10m, 0.20m, 400m, TimeSpan.FromMinutes(1));
        _repository.Loans.Add(loan);
        return loan;
    }

    [Fact]
    public async Task Handle_ShouldReturnOnlyLoansOfRequestedUser()
    {
        var userId = Guid.NewGuid();
        var own = AddLoan(userId);
        AddLoan(Guid.NewGuid());

        var result = await new GetLoansQueryHandler(_repository)
            .Handle(new GetLoansQuery(userId), CancellationToken.None);

        Assert.Equal(own.PublicLoanId, Assert.Single(result).PublicLoanId);
    }

    [Fact]
    public async Task Handle_ForUserWithoutLoans_ShouldReturnEmptyList()
    {
        AddLoan(Guid.NewGuid());

        var result = await new GetLoansQueryHandler(_repository)
            .Handle(new GetLoansQuery(Guid.NewGuid()), CancellationToken.None);

        Assert.Empty(result);
    }

    [Fact]
    public async Task Handle_ForOverdueLoan_ShouldExposePenaltyAndOutstandingIncludingIt()
    {
        var userId = Guid.NewGuid();
        var loan = AddLoan(userId);
        var approvedOn = DateTime.UtcNow;
        loan.Approve(approvedOn);
        var dueOn = loan.DueOn!.Value;
        loan.RequestCollection(dueOn);
        loan.ApplyCollection(100m, dueOn);

        var dto = Assert.Single(await new GetLoansQueryHandler(_repository)
            .Handle(new GetLoansQuery(userId), CancellationToken.None));

        Assert.Equal(LoanStatus.Overdue, dto.Status);
        Assert.Equal(220m, dto.TotalDue);
        Assert.Equal(24.00m, dto.Penalty);
        Assert.Equal(100m, dto.AmountRepaid);
        Assert.Equal(144m, dto.Outstanding);
        Assert.Equal(dueOn, dto.DueOn);
        Assert.Equal(dueOn, dto.OverdueSince);
        Assert.Null(dto.RepaidOn);
    }

    [Fact]
    public async Task Handle_ForRejectedLoan_ShouldExposeReasonAndNoDueDate()
    {
        var userId = Guid.NewGuid();
        AddLoan(userId).Reject("Approval timed out");

        var dto = Assert.Single(await new GetLoansQueryHandler(_repository)
            .Handle(new GetLoansQuery(userId), CancellationToken.None));

        Assert.Equal(LoanStatus.Rejected, dto.Status);
        Assert.Equal("Approval timed out", dto.RejectionReason);
        Assert.Null(dto.DueOn);
    }
}
