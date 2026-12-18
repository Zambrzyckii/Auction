using AuctionServer.Modules.Warehouses.Application.Command.PlaceWarehouseBid;

namespace AuctionServer.Modules.Warehouses.Tests.Application;

public class PlaceWarehouseBidCommandValidatorTests
{
    private readonly PlaceWarehouseBidCommandValidator _validator = new();

    [Fact]
    public void Validate_WhenCommandIsValid_ShouldPass()
    {
        var result = _validator.Validate(new PlaceWarehouseBidCommand(Guid.NewGuid(), Guid.NewGuid(), 50m));

        Assert.True(result.IsValid);
    }

    [Fact]
    public void Validate_WhenWarehouseIdIsEmpty_ShouldFail()
    {
        var result = _validator.Validate(new PlaceWarehouseBidCommand(Guid.Empty, Guid.NewGuid(), 50m));

        var error = Assert.Single(result.Errors);
        Assert.Equal(nameof(PlaceWarehouseBidCommand.PublicWarehouseId), error.PropertyName);
    }

    [Fact]
    public void Validate_WhenUserIdIsEmpty_ShouldFail()
    {
        var result = _validator.Validate(new PlaceWarehouseBidCommand(Guid.NewGuid(), Guid.Empty, 50m));

        var error = Assert.Single(result.Errors);
        Assert.Equal(nameof(PlaceWarehouseBidCommand.UserId), error.PropertyName);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-10)]
    public void Validate_WhenIncrementIsNotPositive_ShouldFail(decimal increment)
    {
        var result = _validator.Validate(new PlaceWarehouseBidCommand(Guid.NewGuid(), Guid.NewGuid(), increment));

        var error = Assert.Single(result.Errors);
        Assert.Equal(nameof(PlaceWarehouseBidCommand.Increment), error.PropertyName);
    }
}
