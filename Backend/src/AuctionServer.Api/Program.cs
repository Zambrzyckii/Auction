using AuctionServer.Api.Infrastructure.Authentication;
using AuctionServer.Api.Infrastructure.Caching;
using AuctionServer.Api.Infrastructure.Gateway;
using AuctionServer.Api.Infrastructure.Health;
using AuctionServer.Api.Infrastructure.Http;
using AuctionServer.Api.Infrastructure.Messaging;
using AuctionServer.Api.Infrastructure.Modules;
using AuctionServer.Api.Infrastructure.Observability;
using AuctionServer.Api.Infrastructure.Push;
using AuctionServer.Api.Infrastructure.RateLimiting;
using AuctionServer.Api.Infrastructure.Secrets;
using AuctionServer.Api.Infrastructure.TestAccount;
using AuctionServer.Api.Infrastructure.UserImport;

var builder = WebApplication.CreateBuilder(args);
builder.Configuration.AddVaultConfiguration();
var connectionString = builder.Configuration.GetConnectionString("DefaultConnection") ?? throw new InvalidOperationException("Missing configuration value 'ConnectionStrings:DefaultConnection'");
var rateLimitingOptions = RateLimitingOptions.Load(builder.Configuration);

builder.AddApiAuthentication();
builder.AddCaching();
builder.AddModules(connectionString);
builder.AddPush();
builder.AddMessaging(connectionString);
builder.AddHttpApi();
builder.AddObservability();
builder.AddGateway();
builder.AddTestAccount();
builder.AddUserImport();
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

public partial class Program;

