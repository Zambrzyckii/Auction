using System.Text.Json.Serialization;
using AuctionServer.Api.Infrastructure.Caching;
using AuctionServer.Modules.Auctions.Infrastructure.Persistence;
using AuctionServer.Modules.Auctions.Presentation;
using AuctionServer.Modules.Banking.Infrastructure.Persistence;
using AuctionServer.Modules.Banking.Presentation;
using AuctionServer.Modules.Casino.Infrastructure.Persistence;
using AuctionServer.Modules.Casino.Presentation;
using AuctionServer.Modules.Profiles.Infrastructure.Persistence;
using AuctionServer.Modules.Profiles.Presentation;
using AuctionServer.Api.Infrastructure;
using AuctionServer.Api.Infrastructure.Authentication;
using AuctionServer.Api.Infrastructure.Gateway;
using AuctionServer.Api.Infrastructure.Health;
using AuctionServer.Api.Infrastructure.Messaging;
using AuctionServer.Api.Infrastructure.Modules;
using AuctionServer.Api.Infrastructure.Push;
using AuctionServer.Api.Infrastructure.Observability;
using AuctionServer.Api.Infrastructure.RateLimiting;
using AuctionServer.Api.Infrastructure.Secrets;
using AuctionServer.Api.Infrastructure.TestAccount;
using AuctionServer.Modules.Identity.Infrastructure.Persistence;
using AuctionServer.Modules.Identity.Presentation;
using AuctionServer.Modules.Inventory.Infrastructure.Persistence;
using AuctionServer.Modules.Inventory.Presentation;
using AuctionServer.Modules.Pawnshop.Infrastructure.Persistence;
using AuctionServer.Modules.Pawnshop.Presentation;
using AuctionServer.Modules.Wallets.Infrastructure.Persistence;
using AuctionServer.Modules.Wallets.Presentation;
using AuctionServer.Modules.Warehouses.Infrastructure.Persistence;
using AuctionServer.Modules.Warehouses.Presentation;
using AuctionServer.Shared.Infrastructure.Delivery;
using AuctionServer.Shared.Integration.Messaging;
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);
builder.Configuration.AddVaultConfiguration();
var connectionString = builder.Configuration.GetConnectionString("DefaultConnection") ?? throw new InvalidOperationException("Missing configuration value 'ConnectionStrings:DefaultConnection'");
var messagingOptions = MessagingOptions.Load(builder.Configuration);
var rateLimitingOptions = RateLimitingOptions.Load(builder.Configuration);
builder.AddApiAuthentication();
builder.AddCaching();
builder.AddModules(connectionString);
builder.Services.AddDbContext<DeliveryDbContext>(options => options.UseNpgsql(connectionString));
builder.Services.AddSingleton(IntegrationEventRecipients.Build());
builder.Services.AddScoped<IIntegrationEventDispatcher, DeliveryDispatcher>();
builder.Services.AddDeliveryProcessor();
builder.Services.AddSingleton<MessagingMetrics>();
builder.Services.AddSingleton(PushOptions.Default);
builder.Services.AddSingleton<PushConnections>();
builder.Services.AddSingleton(PushRoutes.Build());
if (messagingOptions.Transport == MessagingTransport.Rabbit)
{
    builder.Services.AddSingleton(messagingOptions.Rabbit!);
    builder.Services.AddSingleton<RabbitEventPublisher>();
    builder.Services.AddHostedService<RabbitDeliveryConsumer>();
    builder.Services.AddScoped<IIntegrationEventPublisher>(provider =>
        Decorate(provider, provider.GetRequiredService<RabbitEventPublisher>()));
}
else
{
    builder.Services.AddScoped<InProcessEventPublisher>();
    builder.Services.AddScoped<IIntegrationEventPublisher>(provider =>
        Decorate(provider, provider.GetRequiredService<InProcessEventPublisher>()));
}
builder.Services.AddCors(options => options.AddDefaultPolicy(policy =>
    policy.WithOrigins(builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>() ?? [])
        .AllowAnyHeader()
        .AllowAnyMethod()));
builder.Services.AddOpenApi();
builder.Services.AddHealthChecks().AddCheck<DatabaseHealthCheck>("database", tags: [HealthEndpoints.ReadyTag]);
builder.Services.AddExceptionHandler<GlobalExceptionHandler>();
builder.Services.AddProblemDetails();
builder.Services.Configure<RouteHandlerOptions>(options => options.ThrowOnBadRequest = true);
builder.Services.ConfigureHttpJsonOptions(options =>
    options.SerializerOptions.Converters.Add(new JsonStringEnumConverter()));
builder.AddObservability();
builder.AddGateway();
builder.AddTestAccount();
builder.AddApiRateLimiting(rateLimitingOptions);

var app = builder.Build();

if (builder.Configuration.GetValue<bool>("Database:MigrateOnStartup"))
{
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

app.UseForwardedHeaders();
app.UseExceptionHandler();
app.UseCors();
app.UseAuthentication();
app.UseAuthorization();
if (rateLimitingOptions.Enabled) app.UseRateLimiter();

app.MapOpenApi();
app.MapHealthEndpoints();
app.MapPushEndpoints();
app.MapInventoryEndpoints();
app.MapAuctionEndpoints();
app.MapWalletEndpoints();
app.MapIdentityEndpoints();
app.MapWarehouseEndpoints();
app.MapBankEndpoints();
app.MapPawnshopEndpoints();
app.MapCasinoEndpoints();
app.MapProfilesEndpoints();
app.Run();

static IIntegrationEventPublisher Decorate(IServiceProvider provider, IIntegrationEventPublisher transport) =>
    new PushEventPublisher(
        new InstrumentedEventPublisher(transport, provider.GetRequiredService<MessagingMetrics>()),
        provider.GetRequiredService<PushRoutes>(),
        provider.GetRequiredService<PushConnections>(),
        provider.GetRequiredService<ILogger<PushEventPublisher>>());

public partial class Program;

