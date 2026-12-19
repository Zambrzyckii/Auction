using System.Text.Json.Serialization;
using AuctionServer.Api.Infrastructure.Caching;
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

await app.MigrateDatabasesAsync();

app.UseForwardedHeaders();
app.UseExceptionHandler();
app.UseCors();
app.UseAuthentication();
app.UseAuthorization();
if (rateLimitingOptions.Enabled) app.UseRateLimiter();

app.MapOpenApi();
app.MapHealthEndpoints();
app.MapPushEndpoints();
app.MapModuleEndpoints();
app.Run();

static IIntegrationEventPublisher Decorate(IServiceProvider provider, IIntegrationEventPublisher transport) =>
    new PushEventPublisher(
        new InstrumentedEventPublisher(transport, provider.GetRequiredService<MessagingMetrics>()),
        provider.GetRequiredService<PushRoutes>(),
        provider.GetRequiredService<PushConnections>(),
        provider.GetRequiredService<ILogger<PushEventPublisher>>());

public partial class Program;

