using System.Globalization;
using System.Reflection;
using AuctionServer.Api.Infrastructure.Caching;
using AuctionServer.Modules.Auctions;
using AuctionServer.Modules.Auctions.Application.Options;
using AuctionServer.Modules.Banking;
using AuctionServer.Modules.Banking.Application.Options;
using AuctionServer.Modules.Casino;
using AuctionServer.Modules.Casino.Application.Options;
using AuctionServer.Modules.Identity;
using AuctionServer.Modules.Inventory;
using AuctionServer.Modules.Inventory.Application.Options;
using AuctionServer.Modules.Pawnshop;
using AuctionServer.Modules.Pawnshop.Application.Options;
using AuctionServer.Modules.Profiles;
using AuctionServer.Modules.Profiles.Application.Options;
using AuctionServer.Modules.Wallets;
using AuctionServer.Modules.Warehouses;
using AuctionServer.Modules.Warehouses.Application.Options;
using AuctionServer.Shared.Integration.Validators;
using FluentValidation;

namespace AuctionServer.Api.Infrastructure.Modules;

public static class ModulesExtensions
{
    private static readonly Assembly[] ModuleAssemblies =
    [
        typeof(AuctionModuleExtensions).Assembly,
        typeof(WalletModuleExtensions).Assembly,
        typeof(IdentityModuleExtensions).Assembly,
        typeof(InventoryModuleExtension).Assembly,
        typeof(WarehouseModuleExtensions).Assembly,
        typeof(BankingModuleExtensions).Assembly,
        typeof(PawnshopModuleExtensions).Assembly,
        typeof(CasinoModuleExtensions).Assembly,
        typeof(ProfilesModuleExtensions).Assembly
    ];

    public static WebApplicationBuilder AddModules(this WebApplicationBuilder builder, string connectionString)
    {
        var startingFunds = builder.Configuration.GetValue<decimal?>("Wallets:StartingFunds") ?? throw new InvalidOperationException("Missing configuration value 'Wallets:StartingFunds'");
        var starterItems = builder.Configuration.GetSection("Inventory:StarterItems").Get<List<StarterItemDefinition>>() ?? [];
        var warehousesOptions = builder.Configuration.GetSection("Warehouses").Get<WarehousesOptions>() ?? throw new InvalidOperationException("Missing configuration section 'Warehouses'");
        var bankingOptions = builder.Configuration.GetSection("Banking").Get<BankingOptions>() ?? throw new InvalidOperationException("Missing configuration section 'Banking'");
        var pawnshopOptions = builder.Configuration.GetSection("Pawnshop").Get<PawnshopOptions>() ?? throw new InvalidOperationException("Missing configuration section 'Pawnshop'");
        var casinoOptions = builder.Configuration.GetSection("Casino").Get<CasinoOptions>() ?? throw new InvalidOperationException("Missing configuration section 'Casino'");
        var profilesOptions = builder.Configuration.GetSection("Profiles").Get<ProfilesOptions>() ?? throw new InvalidOperationException("Missing configuration section 'Profiles'");
        var auctionReadCacheOptions = builder.Configuration.GetSection("Auctions:ReadCache").Get<AuctionReadCacheOptions>() ?? new AuctionReadCacheOptions();
        var cacheEnabled = CacheOptions.Load(builder.Configuration).Enabled;

        ValidatorOptions.Global.LanguageManager.Culture = new CultureInfo("en");
        builder.Services.AddValidatorsFromAssemblies(ModuleAssemblies);
        builder.Services.AddMediatR(cfg =>
        {
            cfg.RegisterServicesFromAssemblies(ModuleAssemblies);
            cfg.AddOpenBehavior(typeof(ValidationBehaviour<,>));
        });

        builder.Services.AddAuctionModule(connectionString, auctionReadCacheOptions, cacheEnabled);
        builder.Services.AddWalletsModule(connectionString, startingFunds);
        builder.Services.AddIdentityModule(connectionString);
        builder.Services.AddInventoryModule(connectionString, starterItems);
        builder.Services.AddWarehousesModule(connectionString, warehousesOptions);
        builder.Services.AddBankingModule(connectionString, bankingOptions);
        builder.Services.AddPawnshopModule(connectionString, pawnshopOptions);
        builder.Services.AddCasinoModule(connectionString, casinoOptions);
        builder.Services.AddProfilesModule(connectionString, profilesOptions);

        return builder;
    }
}
