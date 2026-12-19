using StackExchange.Redis;

namespace AuctionServer.Api.Infrastructure.Caching;

public static class CachingExtensions
{
    public static WebApplicationBuilder AddCaching(this WebApplicationBuilder builder)
    {
        var options = CacheOptions.Load(builder.Configuration);

        if (!options.Enabled) return builder;

        builder.Services.AddHybridCache();
        if (options.Redis is not null)
            builder.Services.AddStackExchangeRedisCache(redis =>
            {
                var redisOptions = ConfigurationOptions.Parse(options.Redis.ConnectionString);
                redisOptions.AbortOnConnectFail = false;
                redisOptions.ConnectTimeout = 500;
                redisOptions.SyncTimeout = 300;
                redis.ConfigurationOptions = redisOptions;
                redis.InstanceName = "auctionserver:";
            });

        return builder;
    }
}
