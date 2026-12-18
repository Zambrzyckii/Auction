using AuctionServer.Modules.Warehouses.Application.Command.JoinWarehouseWar;

namespace AuctionServer.Modules.Warehouses.Tests.Application;

public class JoinWarehouseWarCommandValidatorTests
{
    private readonly JoinWarehouseWarCommandValidator _validator = new();

    [Fact]
    public void Validate_WhenCommandIsValid_ShouldPass()
    {
        var result = _validator.Validate(new JoinWarehouseWarCommand(Guid.NewGuid(), Guid.NewGuid()));

        Assert.True(result.IsValid);
    }

    [Fact]
    public void Validate_WhenWarehouseIdIsEmpty_ShouldFail()
    {
        var result = _validator.Validate(new JoinWarehouseWarCommand(Guid.Empty, Guid.NewGuid()));

        var error = Assert.Single(result.Errors);
        Assert.Equal(nameof(JoinWarehouseWarCommand.PublicWarehouseId), error.PropertyName);
    }

    [Fact]
    public void Validate_WhenUserIdIsEmpty_ShouldFail()
    {
        var result = _validator.Validate(new JoinWarehouseWarCommand(Guid.NewGuid(), Guid.Empty));

        var error = Assert.Single(result.Errors);
        Assert.Equal(nameof(JoinWarehouseWarCommand.UserId), error.PropertyName);
    }
}
