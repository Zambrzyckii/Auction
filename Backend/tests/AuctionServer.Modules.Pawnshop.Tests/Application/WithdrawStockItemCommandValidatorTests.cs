using AuctionServer.Modules.Pawnshop.Application.Command.WithdrawStockItem;

namespace AuctionServer.Modules.Pawnshop.Tests.Application;

public class WithdrawStockItemCommandValidatorTests
{
    private readonly WithdrawStockItemCommandValidator _validator = new();

    [Fact]
    public void Validate_WhenUserIdEmpty_ShouldFail() =>
        Assert.False(_validator.Validate(new WithdrawStockItemCommand(Guid.Empty, Guid.NewGuid())).IsValid);

    [Fact]
    public void Validate_WhenStockItemIdEmpty_ShouldFail() =>
        Assert.False(_validator.Validate(new WithdrawStockItemCommand(Guid.NewGuid(), Guid.Empty)).IsValid);

    [Fact]
    public void Validate_WithBothIds_ShouldPass() =>
        Assert.True(_validator.Validate(new WithdrawStockItemCommand(Guid.NewGuid(), Guid.NewGuid())).IsValid);
}
