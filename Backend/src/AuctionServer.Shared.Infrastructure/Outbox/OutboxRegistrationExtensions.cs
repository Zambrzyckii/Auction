using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace AuctionServer.Shared.Infrastructure.Outbox;

public static class OutboxRegistrationExtensions
{
    public static IServiceCollection AddOutboxProcessor<TContext>(this IServiceCollection services, string moduleName)
        where TContext : DbContext
    {
        var signal = new OutboxWakeSignal<TContext>();
        var interceptor = new OutboxWakeInterceptor(signal);
        services.AddSingleton(signal);
        services.ConfigureDbContext<TContext>((_, options) => options.AddInterceptors(interceptor));
        services.AddHostedService(provider => new OutboxProcessor<TContext>(
            provider, moduleName, provider.GetRequiredService<ILogger<OutboxProcessor<TContext>>>(), signal));
        return services;
    }
}
