using System.Text.Json;
using AuctionServer.Modules.Banking.Application.Command.CreateLoan;
using AuctionServer.Modules.Banking.Application.Options;
using AuctionServer.Modules.Banking.Domain.Enums;
using AuctionServer.Modules.Banking.Domain.Exceptions;
using AuctionServer.Shared.Integration.Events.Banking;

namespace AuctionServer.Modules.Banking.Tests.Application;

public class CreateLoanCommandHandlerTests
{
    private readonly FakeBankingRepository _repository = new();

    private CreateLoanCommandHandler CreateHandler(decimal penaltyRate = 0.20m)
    {
        var options = new BankingOptions(penaltyRate, TimeSpan.FromMinutes(2), TimeSpan.FromMinutes(15),
            TimeSpan.FromMinutes(15),
            [
                new LoanOfferDefinition("Quick", 200m, 0.10m, TimeSpan.FromMinutes(1), 400m),
                new LoanOfferDefinition("Standard", 1000m, 0.15m, TimeSpan.FromMinutes(10), 2000m)
            ]);
        return new CreateLoanCommandHandler(_repository, options);
    }

    [Fact]
    public async Task Handle_ShouldStorePendingLoanSnapshottingOfferAndConfiguredPenaltyRate()
    {
        var userId = Guid.NewGuid();

        var publicLoanId = await CreateHandler(penaltyRate: 0.35m)
            .Handle(new CreateLoanCommand(userId, "Standard"), CancellationToken.None);

        var loan = Assert.Single(_repository.Loans);
        Assert.Equal(publicLoanId, loan.PublicLoanId);
        Assert.Equal(userId, loan.UserId);
        Assert.Equal(LoanStatus.PendingApproval, loan.Status);
        Assert.Equal("Standard", loan.OfferName);
        Assert.Equal(1000m, loan.Principal);
        Assert.Equal(1150m, loan.TotalDue);
        Assert.Equal(0.35m, loan.PenaltyRate);
        Assert.Equal(2000m, loan.RequiredTurnover);
        Assert.Equal(TimeSpan.FromMinutes(10), loan.Term);
    }

    [Fact]
    public async Task Handle_ShouldEmitLoanRequestedEventCarryingPrincipalAndRequiredTurnover()
    {
        var userId = Guid.NewGuid();

        var publicLoanId = await CreateHandler()
            .Handle(new CreateLoanCommand(userId, "Quick"), CancellationToken.None);

        var message = Assert.Single(_repository.Outbox);
        Assert.Equal(nameof(LoanRequestedEvent), message.Type);
        var requested = JsonSerializer.Deserialize<LoanRequestedEvent>(message.Content);
        Assert.NotNull(requested);
        Assert.Equal(message.Id, requested.EventId);
        Assert.Equal(publicLoanId, requested.PublicLoanId);
        Assert.Equal(userId, requested.UserId);
        Assert.Equal(200m, requested.Principal);
        Assert.Equal(400m, requested.RequiredTurnover);
    }

    [Fact]
    public async Task Handle_WithUnknownOffer_ShouldThrowNotFoundAndStoreNothing()
    {
        var handler = CreateHandler();

        await Assert.ThrowsAsync<BankingExceptions.LoanOfferNotFoundException>(() =>
            handler.Handle(new CreateLoanCommand(Guid.NewGuid(), "Platinum"), CancellationToken.None));

        Assert.Empty(_repository.Loans);
        Assert.Empty(_repository.Outbox);
    }
}
