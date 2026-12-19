namespace AuctionServer.Api.Infrastructure.Push;

public static class PushExtensions
{
    public static WebApplicationBuilder AddPush(this WebApplicationBuilder builder)
    {
        builder.Services.AddSingleton(PushOptions.Default);
        builder.Services.AddSingleton<PushConnections>();
        builder.Services.AddSingleton(PushRoutes.Build());

        return builder;
    }
}
