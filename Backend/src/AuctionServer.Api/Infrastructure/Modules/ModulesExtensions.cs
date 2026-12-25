using System.Globalization;
using System.Reflection;
using AuctionServer.Api.Infrastructure.Authentication;
using AuctionServer.Api.Infrastructure.Caching;
using AuctionServer.Modules.Auctions;
using AuctionServer.Modules.Auctions.Application.Options;
using AuctionServer.Modules.Auctions.Infrastructure.Persistence;
using AuctionServer.Modules.Auctions.Presentation;
using AuctionServer.Modules.Banking;
using AuctionServer.Modules.Banking.Application.Options;
using AuctionServer.Modules.Banking.Infrastructure.Persistence;
using AuctionServer.Modules.Banking.Presentation;
using AuctionServer.Modules.Casino;
using AuctionServer.Modules.Casino.Application.Options;
using AuctionServer.Modules.Casino.Infrastructure.Persistence;
using AuctionServer.Modules.Casino.Presentation;
using AuctionServer.Modules.Identity;
using AuctionServer.Modules.Identity.Application.Options;
using AuctionServer.Modules.Identity.Infrastructure.Persistence;
using AuctionServer.Modules.Identity.Presentation;
using AuctionServer.Modules.Inventory;
using AuctionServer.Modules.Inventory.Application.Options;
using AuctionServer.Modules.Inventory.Infrastructure.Persistence;
using AuctionServer.Modules.Inventory.Presentation;
using AuctionServer.Modules.Pawnshop;
using AuctionServer.Modules.Pawnshop.Application.Options;
using AuctionServer.Modules.Pawnshop.Infrastructure.Persistence;
using AuctionServer.Modules.Pawnshop.Presentation;
using AuctionServer.Modules.Profiles;
using AuctionServer.Modules.Profiles.Application.Options;
using AuctionServer.Modules.Profiles.Infrastructure.Persistence;
using AuctionServer.Modules.Profiles.Presentation;
using AuctionServer.Modules.Wallets;
using AuctionServer.Modules.Wallets.Infrastructure.Persistence;
using AuctionServer.Modules.Wallets.Presentation;
using AuctionServer.Modules.Warehouses;
using AuctionServer.Modules.Warehouses.Application.Options;
using AuctionServer.Modules.Warehouses.Infrastructure.Persistence;
using AuctionServer.Modules.Warehouses.Presentation;
using AuctionServer.Shared.Infrastructure.Delivery;
using AuctionServer.Shared.Integration.Validators;
using FluentValidation;
using Microsoft.EntityFrameworkCore;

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
        var oidcOptions = OidcOptions.Load(builder.Configuration);
        var userDirectoryOptions = new UserDirectoryOptions(
            Enabled: oidcOptions.Enabled,
            AdminAddress: oidcOptions.AdminAddress,
            TokenAddress: oidcOptions.TokenAddress,
            ClientId: oidcOptions.AdminClientId,
            ClientSecret: oidcOptions.AdminClientSecret);
        var sessionIssuerOptions = new SessionIssuerOptions(
            Enabled: oidcOptions.Enabled,
            TokenAddress: oidcOptions.TokenAddress,
            RevocationAddress: oidcOptions.RevocationAddress,
            ClientId: oidcOptions.LoginClientId,
            ClientSecret: oidcOptions.LoginClientSecret);

        ValidatorOptions.Global.LanguageManager.Culture = new CultureInfo("en");
        builder.Services.AddValidatorsFromAssemblies(ModuleAssemblies);
        builder.Services.AddMediatR(cfg =>
        {
            cfg.RegisterServicesFromAssemblies(ModuleAssemblies);
            cfg.AddOpenBehavior(typeof(ValidationBehaviour<,>));
        });

        builder.Services.AddAuctionModule(connectionString, auctionReadCacheOptions, cacheEnabled);
        builder.Services.AddWalletsModule(connectionString, startingFunds);
        builder.Services.AddIdentityModule(connectionString, userDirectoryOptions, sessionIssuerOptions);
        builder.Services.AddInventoryModule(connectionString, starterItems);
        builder.Services.AddWarehousesModule(connectionString, warehousesOptions);
        builder.Services.AddBankingModule(connectionString, bankingOptions);
        builder.Services.AddPawnshopModule(connectionString, pawnshopOptions);
        builder.Services.AddCasinoModule(connectionString, casinoOptions);
        builder.Services.AddProfilesModule(connectionString, profilesOptions);

        return builder;
    }

    public static async Task MigrateDatabasesAsync(this WebApplication app)
    {
        if (!app.Configuration.GetValue<bool>("Database:MigrateOnStartup")) return;

        using var scope = app.Services.CreateScope();
        await scope.ServiceProvider.GetRequiredService<IdentityDbContext>().Database.MigrateAsync();
        await scope.ServiceProvider.GetRequiredService<WalletDbContext>().Database.MigrateAsync();
        await scope.ServiceProvider.GetRequiredService<AuctionDbContext>().Database.MigrateAsync();
        await scope.ServiceProvider.GetRequiredService<InventoryDbContext>().Database.MigrateAsync();
        await scope.ServiceProvider.GetRequiredService<WarehouseDbContext>().Database.MigrateAsync();
        await scope.ServiceProvider.GetRequiredService<BankingDbContext>().Database.MigrateAsync();
        await scope.ServiceProvider.GetRequiredService<PawnshopDbContext>().Database.MigrateAsync();
        await scope.ServiceProvider.GetRequiredService<CasinoDbContext>().Database.MigrateAsync();
        await scope.ServiceProvider.GetRequiredService<ProfilesDbContext>().Database.MigrateAsync();
        await scope.ServiceProvider.GetRequiredService<DeliveryDbContext>().Database.MigrateAsync();
    }

    public static IEndpointRouteBuilder MapModuleEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapInventoryEndpoints();
        app.MapAuctionEndpoints();
        app.MapWalletEndpoints();
        app.MapIdentityEndpoints();
        app.MapWarehouseEndpoints();
        app.MapBankEndpoints();
        app.MapPawnshopEndpoints();
        app.MapCasinoEndpoints();
        app.MapProfilesEndpoints();

        return app;
    }
}
