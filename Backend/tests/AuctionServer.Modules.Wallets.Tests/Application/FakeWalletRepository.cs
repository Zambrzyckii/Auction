using AuctionServer.Modules.Wallets.Application.Interfaces.Persistence;
using AuctionServer.Modules.Wallets.Domain.Entities;
using AuctionServer.Modules.Wallets.Domain.Exceptions;
using AuctionServer.Shared.Infrastructure.Outbox;

namespace AuctionServer.Modules.Wallets.Tests.Application;

public sealed class FakeWalletRepository : IWalletRepository
{
    private readonly Dictionary<Guid, Wallet> _wallets = [];
    private readonly HashSet<Guid> _processedEvents = [];

    public List<Transfer> SavedTransfers { get; } = [];
    public List<OutboxMessage> Outbox { get; } = [];
    public int SaveCount { get; private set; }
    public int ApplyOnceCalls { get; private set; }

    public Wallet Seed(decimal availableFunds = 0m, Guid? userId = null)
    {
        var wallet = new Wallet { UserId = userId ?? Guid.NewGuid() };
        if (availableFunds > 0) wallet.GrantStartingFunds(availableFunds);
        _wallets[wallet.UserId] = wallet;
        return wallet;
    }

    public Wallet? Find(Guid userId) => _wallets.GetValueOrDefault(userId);

    public bool WasProcessed(Guid eventId) => _processedEvents.Contains(eventId);

    public Task SaveUserFundsAsync(CancellationToken token)
    {
        SaveCount++;
        return Task.CompletedTask;
    }

    public Task<Wallet> GetUserWalletByIdAsync(Guid userPublicId, CancellationToken token) =>
        Task.FromResult(_wallets.GetValueOrDefault(userPublicId)
                        ?? throw new WalletExceptions.UserWithThisIdDontHaveWallet(userPublicId));

    public Task<Wallet> GetUserWalletByIdAsyncReadOnly(Guid userPublicId, CancellationToken token) =>
        GetUserWalletByIdAsync(userPublicId, token);

    public Task AddWalletAsync(Wallet wallet, CancellationToken token)
    {
        if (!_wallets.TryAdd(wallet.UserId, wallet)) throw new WalletExceptions.WalletAlreadyExistException();
        return Task.CompletedTask;
    }

    public Task SaveTransferAsync(Transfer transfer, CancellationToken token)
    {
        SavedTransfers.Add(transfer);
        return Task.CompletedTask;
    }

    public Task<List<Transfer>> GetUserTransfersReadOnlyAsync(Guid userPublicId, CancellationToken token) =>
        Task.FromResult(SavedTransfers
            .Where(t => t.SenderUserId == userPublicId || t.RecipientUserId == userPublicId)
            .ToList());

    public Task ApplyOnceAsync(Guid eventId, Func<Task> change, CancellationToken token) =>
        ApplyOnceAsync(eventId, async () =>
        {
            await change();
            return (OutboxMessage?)null;
        }, token);

    public async Task ApplyOnceAsync(Guid eventId, Func<Task<OutboxMessage?>> change, CancellationToken token)
    {
        ApplyOnceCalls++;
        if (_processedEvents.Contains(eventId)) return;

        var reply = await change();
        _processedEvents.Add(eventId);
        if (reply is not null) Outbox.Add(reply);
    }
}
