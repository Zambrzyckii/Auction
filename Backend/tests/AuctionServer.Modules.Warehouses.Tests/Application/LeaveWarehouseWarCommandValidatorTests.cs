using AuctionServer.Modules.Warehouses.Application.Command.LeaveWarehouseWar;

namespace AuctionServer.Modules.Warehouses.Tests.Application;

public class LeaveWarehouseWarCommandValidatorTests
{
    private readonly LeaveWarehouseWarCommandValidator _validator = new();

    [Fact]
    public void Validate_WhenCommandIsValid_ShouldPass()
    {
        var result = _validator.Validate(new LeaveWarehouseWarCommand(Guid.NewGuid(), Guid.NewGuid()));

        Assert.True(result.IsValid);
    }

    [Fact]
    public void Validate_WhenWarehouseIdIsEmpty_ShouldFail()
    {
        var result = _validator.Validate(new LeaveWarehouseWarCommand(Guid.Empty, Guid.NewGuid()));

        var error = Assert.Single(result.Errors);
        Assert.Equal(nameof(LeaveWarehouseWarCommand.PublicWarehouseId), error.PropertyName);
    }

    [Fact]
    public void Validate_WhenUserIdIsEmpty_ShouldFail()
    {
        var result = _validator.Validate(new LeaveWarehouseWarCommand(Guid.NewGuid(), Guid.Empty));

        var error = Assert.Single(result.Errors);
        Assert.Equal(nameof(LeaveWarehouseWarCommand.UserId), error.PropertyName);
    }
}
