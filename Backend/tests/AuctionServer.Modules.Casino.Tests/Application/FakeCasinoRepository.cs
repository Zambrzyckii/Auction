using AuctionServer.Modules.Casino.Application.Interfaces;
using AuctionServer.Modules.Casino.Domain.Entities;
using AuctionServer.Modules.Casino.Domain.Enums;
using AuctionServer.Modules.Casino.Domain.Exceptions;
using AuctionServer.Shared.Infrastructure.Outbox;

namespace AuctionServer.Modules.Casino.Tests.Application;

public sealed class FakeCasinoRepository : ICasinoRepository
{
    public ChipAccount? Account { get; set; }
    public ChipPurchase? Purchase { get; set; }
    public BlackjackHand? Hand { get; set; }
    public List<RouletteSpin> Spins { get; set; } = [];
    public List<BlackjackHand> CompletedHands { get; set; } = [];

    public List<ChipAccount> AddedAccounts { get; } = [];
    public List<RouletteSpin> SavedSpins { get; } = [];
    public List<BlackjackHand> SavedHands { get; } = [];
    public List<OutboxMessage> SavedOutbox { get; } = [];
    public ChipPurchase? SavedPurchase { get; private set; }
    public int SaveCount { get; private set; }
    public int RequestedHistorySize { get; private set; }

    public Task<ChipAccount?> FindAccountByUserIdAsync(Guid userId, CancellationToken token) =>
        Task.FromResult(Account is not null && Account.UserId == userId ? Account : null);

    public Task<ChipAccount> GetAccountByUserIdAsync(Guid userId, CancellationToken token) =>
        Account is not null && Account.UserId == userId
            ? Task.FromResult(Account)
            : throw new CasinoExceptions.ChipAccountNotFoundException();

    public Task<ChipAccount?> GetAccountReadOnlyAsync(Guid userId, CancellationToken token) =>
        FindAccountByUserIdAsync(userId, token);

    public Task<ChipPurchase> GetPurchaseByPublicIdAsync(Guid publicPurchaseId, CancellationToken token) =>
        Purchase is not null && Purchase.PublicPurchaseId == publicPurchaseId
            ? Task.FromResult(Purchase)
            : throw new CasinoExceptions.ChipPurchaseNotFoundException();

    public Task<ChipPurchase?> GetLatestPurchaseReadOnlyAsync(Guid userId, CancellationToken token) =>
        Task.FromResult(Purchase is not null && Purchase.UserId == userId ? Purchase : null);

    public Task ApplyOnceAsync(Guid eventId, Func<Task> change, CancellationToken token) => change();

    public Task<List<RouletteSpin>> GetRecentSpinsReadOnlyAsync(Guid userId, int take, CancellationToken token)
    {
        RequestedHistorySize = take;
        return Task.FromResult(Spins.Take(take).ToList());
    }

    public Task<BlackjackHand> GetHandByPublicIdAsync(Guid publicHandId, CancellationToken token) =>
        Hand is not null && Hand.PublicHandId == publicHandId
            ? Task.FromResult(Hand)
            : throw new CasinoExceptions.HandNotFoundException();

    public Task<BlackjackHand?> GetActiveHandReadOnlyAsync(Guid userId, CancellationToken token) =>
        Task.FromResult(Hand is not null && Hand.UserId == userId
            && Hand.Status == BlackjackHandStatus.InProgress ? Hand : null);

    public Task<List<BlackjackHand>> GetRecentCompletedHandsReadOnlyAsync(Guid userId, int take, CancellationToken token)
    {
        RequestedHistorySize = take;
        return Task.FromResult(CompletedHands.Take(take).ToList());
    }

    public void AddAccount(ChipAccount account) => AddedAccounts.Add(account);

    public Task SaveNewSpinAsync(RouletteSpin spin, CancellationToken token)
    {
        SavedSpins.Add(spin);
        SaveCount++;
        return Task.CompletedTask;
    }

    public Task SaveNewHandAsync(BlackjackHand hand, CancellationToken token)
    {
        SavedHands.Add(hand);
        SaveCount++;
        return Task.CompletedTask;
    }

    public Task SaveChangesAsync(CancellationToken token)
    {
        SaveCount++;
        return Task.CompletedTask;
    }

    public Task SaveNewPurchaseWithOutboxAsync(ChipPurchase purchase, OutboxMessage outboxMessage, CancellationToken token)
    {
        SavedPurchase = purchase;
        SavedOutbox.Add(outboxMessage);
        SaveCount++;
        return Task.CompletedTask;
    }

    public Task SaveChangesWithOutboxAsync(OutboxMessage outboxMessage, CancellationToken token)
    {
        SavedOutbox.Add(outboxMessage);
        SaveCount++;
        return Task.CompletedTask;
    }
}
