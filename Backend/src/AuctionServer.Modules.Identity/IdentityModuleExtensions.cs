using AuctionServer.Modules.Identity.Application.Interfaces;
using AuctionServer.Modules.Identity.Application.Options;
using AuctionServer.Modules.Identity.Infrastructure.Persistence;
using AuctionServer.Modules.Identity.Infrastructure.SessionIssuer;
using AuctionServer.Modules.Identity.Infrastructure.UserDirectory;
using AuctionServer.Shared.Infrastructure.Outbox;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace AuctionServer.Modules.Identity;

public static class IdentityModuleExtensions
{
    private static readonly TimeSpan UserDirectoryTimeout = TimeSpan.FromSeconds(10);

    public static IServiceCollection AddIdentityModule(
        this IServiceCollection services, string connectionString, UserDirectoryOptions userDirectoryOptions)
    {
        services.AddDbContext<IdentityDbContext>(options => options.UseNpgsql(connectionString));

        services.AddScoped<IAuthRepository, AuthRepository>();

        if (userDirectoryOptions.Enabled)
        {
            services.AddSingleton(userDirectoryOptions);
            services.AddHttpClient<IUserDirectory, KeycloakUserDirectory>(client => client.Timeout = UserDirectoryTimeout);
        }
        else
        {
            services.AddSingleton<IUserDirectory, NoOpUserDirectory>();
        }

        services.AddSingleton<ISessionIssuer, DisabledSessionIssuer>();

        services.AddOutboxProcessor<IdentityDbContext>("Identity");
        
        return services;
    }
}