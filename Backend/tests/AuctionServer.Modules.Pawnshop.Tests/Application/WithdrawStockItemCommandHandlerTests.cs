using System.Text.Json;
using AuctionServer.Modules.Pawnshop.Application.Command.WithdrawStockItem;
using AuctionServer.Modules.Pawnshop.Domain.Entities;
using AuctionServer.Modules.Pawnshop.Domain.Enums;
using AuctionServer.Modules.Pawnshop.Domain.Exceptions;
using AuctionServer.Shared.Integration.Events.Pawnshop;

namespace AuctionServer.Modules.Pawnshop.Tests.Application;

public class WithdrawStockItemCommandHandlerTests
{
    private readonly FakePawnshopRepository _repository = new();

    private StockItem AddItem(Guid userId, TimeSpan sellAfterFromNow)
    {
        var item = new StockItem
        {
            PublicPawnshopId = Guid.NewGuid(),
            UserId = userId,
            Name = "Pawned Rare Good",
            Rarity = PawnshopRarity.Rare,
            Price = 437m,
            PayoutRate = 0.5m,
            SpawnedOn = DateTime.UtcNow,
            SellAfter = DateTime.UtcNow + sellAfterFromNow
        };
        _repository.StockItems.Add(item);
        return item;
    }

    [Fact]
    public async Task Handle_WhenOwnerWithdrawsInsideWindow_ShouldResolveItemAndQueueWithdrawnEvent()
    {
        var userId = Guid.NewGuid();
        var item = AddItem(userId, TimeSpan.FromMinutes(5));
        var handler = new WithdrawStockItemCommandHandler(_repository);

        await handler.Handle(new WithdrawStockItemCommand(userId, item.PublicStockItemId), CancellationToken.None);

        Assert.Equal(StockItemStatus.Withdrawn, item.Status);
        var message = Assert.Single(_repository.Outbox);
        Assert.Equal(nameof(PawnshopItemWithdrawnEvent), message.Type);
        var withdrawn = JsonSerializer.Deserialize<PawnshopItemWithdrawnEvent>(message.Content)!;
        Assert.Equal(item.PublicPawnshopId, withdrawn.PublicPawnshopId);
        Assert.Equal(item.PublicStockItemId, withdrawn.PublicStockItemId);
        Assert.Equal(userId, withdrawn.UserId);
        Assert.Equal("Pawned Rare Good", withdrawn.Name);
        Assert.Equal("Rare", withdrawn.Rarity);
        Assert.Equal(437m, withdrawn.Price);
    }

    [Fact]
    public async Task Handle_WhenItemBelongsToSomeoneElse_ShouldReportNotFoundAndKeepItemInStock()
    {
        var item = AddItem(Guid.NewGuid(), TimeSpan.FromMinutes(5));
        var handler = new WithdrawStockItemCommandHandler(_repository);

        await Assert.ThrowsAsync<PawnshopExceptions.StockItemNotFoundException>(
            () => handler.Handle(new WithdrawStockItemCommand(Guid.NewGuid(), item.PublicStockItemId),
                CancellationToken.None));

        Assert.Equal(StockItemStatus.InStock, item.Status);
        Assert.Empty(_repository.Outbox);
    }

    [Fact]
    public async Task Handle_WhenWindowAlreadyClosed_ShouldThrowWithoutQueueingEvent()
    {
        var userId = Guid.NewGuid();
        var item = AddItem(userId, TimeSpan.FromSeconds(-1));
        var handler = new WithdrawStockItemCommandHandler(_repository);

        await Assert.ThrowsAsync<PawnshopExceptions.StockWindowClosedException>(
            () => handler.Handle(new WithdrawStockItemCommand(userId, item.PublicStockItemId),
                CancellationToken.None));

        Assert.Equal(StockItemStatus.InStock, item.Status);
        Assert.Empty(_repository.Outbox);
    }

    [Fact]
    public async Task Handle_WhenWithdrawnTwice_ShouldQueueOnlyOneEvent()
    {
        var userId = Guid.NewGuid();
        var item = AddItem(userId, TimeSpan.FromMinutes(5));
        var handler = new WithdrawStockItemCommandHandler(_repository);
        var command = new WithdrawStockItemCommand(userId, item.PublicStockItemId);
        await handler.Handle(command, CancellationToken.None);

        await Assert.ThrowsAsync<PawnshopExceptions.StockItemNotInStockException>(
            () => handler.Handle(command, CancellationToken.None));

        Assert.Single(_repository.Outbox);
    }
}
