using AuctionServer.Api.Infrastructure.Push;
using AuctionServer.Shared.Infrastructure.Delivery;
using AuctionServer.Shared.Integration.Messaging;
using Microsoft.EntityFrameworkCore;

namespace AuctionServer.Api.Infrastructure.Messaging;

public static class MessagingExtensions
{
    public static WebApplicationBuilder AddMessaging(this WebApplicationBuilder builder, string connectionString)
    {
        var messagingOptions = MessagingOptions.Load(builder.Configuration);

        builder.Services.AddDbContext<DeliveryDbContext>(options => options.UseNpgsql(connectionString));
        builder.Services.AddSingleton(IntegrationEventRecipients.Build());
        builder.Services.AddScoped<IIntegrationEventDispatcher, DeliveryDispatcher>();
        builder.Services.AddDeliveryProcessor();
        builder.Services.AddSingleton<MessagingMetrics>();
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

        return builder;
    }

    private static IIntegrationEventPublisher Decorate(IServiceProvider provider, IIntegrationEventPublisher transport) =>
        new PushEventPublisher(
            new InstrumentedEventPublisher(transport, provider.GetRequiredService<MessagingMetrics>()),
            provider.GetRequiredService<PushRoutes>(),
            provider.GetRequiredService<PushConnections>(),
            provider.GetRequiredService<ILogger<PushEventPublisher>>());
}
