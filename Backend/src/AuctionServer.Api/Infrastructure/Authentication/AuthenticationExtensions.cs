using System.Security.Claims;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;

namespace AuctionServer.Api.Infrastructure.Authentication;

public static class AuthenticationExtensions
{
    public static WebApplicationBuilder AddApiAuthentication(this WebApplicationBuilder builder)
    {
        var oidc = OidcOptions.Load(builder.Configuration);

        builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
            .AddJwtBearer(options => ConfigureOidc(options, oidc, builder.Configuration["Jwt:Audience"]))
            .AddScheme<ApiKeyAuthenticationOptions, ApiKeyAuthenticationHandler>(
                ApiKeyAuthenticationOptions.SchemeName, options => options.ApiKey = builder.Configuration["Bots:ApiKey"]);

        builder.Services.AddAuthorization(options =>
        {
            options.AddPolicy("Bot", policy => policy.RequireRole("Bot"));
            options.AddPolicy("BotProvisioning", policy =>
            {
                policy.AuthenticationSchemes.Add(ApiKeyAuthenticationOptions.SchemeName);
                policy.RequireAuthenticatedUser();
            });
        });

        return builder;
    }

    private static void ConfigureOidc(JwtBearerOptions options, OidcOptions oidc, string? audience)
    {
        options.MetadataAddress = oidc.MetadataAddress;
        options.RequireHttpsMetadata = false;
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidIssuer = oidc.Authority,
            ValidAudience = audience
        };

        options.TokenHandlers.OfType<JsonWebTokenHandler>().Single()
            .InboundClaimTypeMap.Remove(JwtRegisteredClaimNames.Sub);
        options.Events = new JwtBearerEvents
        {
            OnTokenValidated = context =>
            {
                if (context.Principal?.FindFirst(ClaimTypes.NameIdentifier) is null)
                    context.Fail("The token has no nameid claim");
                return Task.CompletedTask;
            }
        };
    }
}
