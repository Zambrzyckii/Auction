using AuctionServer.Modules.Warehouses.Application.Options;
using Microsoft.Extensions.DependencyInjection;

namespace AuctionServer.Modules.Warehouses.Tests.Application;

public class WarehouseModuleExtensionsTests
{
    private static WarehouseTierDefinition ValidTier() =>
        new("Small", 3, 5, 500m, [10m, 50m, 100m], [new RarityWeight("Common", 80), new RarityWeight("Rare", 20)]);

    private static WarehousesOptions ValidOptions() =>
        new(PoolSize: 3, MinPlayers: 3, MaxPlayers: 5,
            JoinCountdown: TimeSpan.FromSeconds(30), RaiseWindow: TimeSpan.FromSeconds(10),
            LobbyTimeout: TimeSpan.FromMinutes(10),
            Tiers: [ValidTier()],
            EstimateVariants: [new EstimateVariant(1, 0.3m, 0.7m)]);

    private static void AddModule(WarehousesOptions options) =>
        new ServiceCollection().AddWarehousesModule("Host=localhost", options);

    private static WarehousesOptions WithTier(WarehouseTierDefinition tier) =>
        ValidOptions() with { Tiers = [tier] };

    private static WarehousesOptions WithVariant(EstimateVariant variant) =>
        ValidOptions() with { EstimateVariants = [variant] };

    [Fact]
    public void AddWarehousesModule_WithValidOptions_ShouldNotThrow() => AddModule(ValidOptions());

    [Fact]
    public void AddWarehousesModule_WhenPlayerLimitsAreEqualAtTwo_ShouldNotThrow() =>
        AddModule(ValidOptions() with { MinPlayers = 2, MaxPlayers = 2 });

    [Fact]
    public void AddWarehousesModule_WhenVariantHasEqualMultipliers_ShouldNotThrow() =>
        AddModule(WithVariant(new EstimateVariant(1, 0.5m, 0.5m)));

    [Theory]
    [InlineData(0)]
    [InlineData(-1)]
    public void AddWarehousesModule_WhenPoolSizeIsNotPositive_ShouldThrow(int poolSize) =>
        Assert.Throws<ArgumentException>(() => AddModule(ValidOptions() with { PoolSize = poolSize }));

    [Theory]
    [InlineData(1, 5)]
    [InlineData(3, 2)]
    public void AddWarehousesModule_WhenPlayerLimitsAreInvalid_ShouldThrow(int minPlayers, int maxPlayers) =>
        Assert.Throws<ArgumentException>(() =>
            AddModule(ValidOptions() with { MinPlayers = minPlayers, MaxPlayers = maxPlayers }));

    [Fact]
    public void AddWarehousesModule_WhenNoTiers_ShouldThrow() =>
        Assert.Throws<ArgumentException>(() => AddModule(ValidOptions() with { Tiers = [] }));

    [Fact]
    public void AddWarehousesModule_WhenNoEstimateVariants_ShouldThrow() =>
        Assert.Throws<ArgumentException>(() => AddModule(ValidOptions() with { EstimateVariants = [] }));

    [Theory]
    [InlineData(0, 0.3, 0.7)]
    [InlineData(1, 0, 0.7)]
    [InlineData(1, 0.8, 0.7)]
    public void AddWarehousesModule_WhenEstimateVariantIsInvalid_ShouldThrow(int weight, double min, double max) =>
        Assert.Throws<ArgumentException>(() =>
            AddModule(WithVariant(new EstimateVariant(weight, (decimal)min, (decimal)max))));

    [Fact]
    public void AddWarehousesModule_WhenOnlyOneVariantIsInvalid_ShouldThrow() =>
        Assert.Throws<ArgumentException>(() => AddModule(ValidOptions() with
        {
            EstimateVariants = [new EstimateVariant(1, 0.3m, 0.7m), new EstimateVariant(0, 1m, 2m)]
        }));

    [Theory]
    [InlineData("", 3, 5, 500)]
    [InlineData("  ", 3, 5, 500)]
    [InlineData("Small", 0, 5, 500)]
    [InlineData("Small", 4, 3, 500)]
    [InlineData("Small", 3, 5, 0)]
    [InlineData("Small", 3, 5, -10)]
    public void AddWarehousesModule_WhenTierScalarsAreInvalid_ShouldThrow(string name, int itemMin, int itemMax,
        decimal entryFee) =>
        Assert.Throws<ArgumentException>(() => AddModule(WithTier(ValidTier() with
        {
            Name = name, ItemCountMin = itemMin, ItemCountMax = itemMax, EntryFee = entryFee
        })));

    [Fact]
    public void AddWarehousesModule_WhenItemCountRangeIsSingleValue_ShouldNotThrow() =>
        AddModule(WithTier(ValidTier() with { ItemCountMin = 4, ItemCountMax = 4 }));

    [Fact]
    public void AddWarehousesModule_WhenTierHasNoIncrements_ShouldThrow() =>
        Assert.Throws<ArgumentException>(() => AddModule(WithTier(ValidTier() with { Increments = [] })));

    [Theory]
    [InlineData(0)]
    [InlineData(-10)]
    public void AddWarehousesModule_WhenTierIncrementIsNotPositive_ShouldThrow(decimal increment) =>
        Assert.Throws<ArgumentException>(() =>
            AddModule(WithTier(ValidTier() with { Increments = [10m, increment] })));

    [Fact]
    public void AddWarehousesModule_WhenTierHasNoRarityWeights_ShouldThrow() =>
        Assert.Throws<ArgumentException>(() => AddModule(WithTier(ValidTier() with { RarityWeights = [] })));

    [Fact]
    public void AddWarehousesModule_WhenRarityWeightIsZero_ShouldThrow() =>
        Assert.Throws<ArgumentException>(() =>
            AddModule(WithTier(ValidTier() with { RarityWeights = [new RarityWeight("Common", 0)] })));

    [Theory]
    [InlineData("Mythic")]
    [InlineData("common")]
    public void AddWarehousesModule_WhenRarityIsUnknown_ShouldThrow(string rarity) =>
        Assert.Throws<ArgumentException>(() =>
            AddModule(WithTier(ValidTier() with { RarityWeights = [new RarityWeight(rarity, 10)] })));

    [Fact]
    public void AddWarehousesModule_WhenSecondTierIsMisconfigured_ShouldNameThatTier()
    {
        var broken = ValidTier() with { Name = "Broken", EntryFee = 0m };

        var exception = Assert.Throws<ArgumentException>(() =>
            AddModule(ValidOptions() with { Tiers = [ValidTier(), broken] }));

        Assert.Contains("Broken", exception.Message);
    }
}
