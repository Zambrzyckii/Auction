using AuctionServer.Modules.Banking.Application.Interfaces;
using AuctionServer.Modules.Banking.Domain.Entities;
using AuctionServer.Modules.Banking.Domain.Exceptions;
using AuctionServer.Shared.Infrastructure.Outbox;

namespace AuctionServer.Modules.Banking.Tests.Application;

public sealed class FakeBankingRepository : IBankingRepository
{
    private readonly HashSet<Guid> _processedEvents = [];

    public List<Loan> Loans { get; } = [];
    public List<OutboxMessage> Outbox { get; } = [];

    public Task<Loan> GetLoanByPublicIdAsync(Guid publicLoanId, CancellationToken token)
    {
        var loan = Loans.SingleOrDefault(l => l.PublicLoanId == publicLoanId)
                   ?? throw new BankingExceptions.LoanNotFoundException(publicLoanId);
        return Task.FromResult(loan);
    }

    public async Task ApplyOnceAsync(Guid eventId, Func<Task> change, CancellationToken token)
    {
        if (_processedEvents.Contains(eventId)) return;
        await change();
        _processedEvents.Add(eventId);
    }

    public Task SaveNewLoanWithOutboxAsync(Loan loan, OutboxMessage outboxMessage, CancellationToken token)
    {
        Loans.Add(loan);
        Outbox.Add(outboxMessage);
        return Task.CompletedTask;
    }

    public Task SaveLoanWithOutboxAsync(OutboxMessage outboxMessage, CancellationToken token)
    {
        Outbox.Add(outboxMessage);
        return Task.CompletedTask;
    }

    public Task<List<Loan>> GetUserLoansReadOnlyAsync(Guid userId, CancellationToken token) =>
        Task.FromResult(Loans.Where(l => l.UserId == userId).ToList());
}
