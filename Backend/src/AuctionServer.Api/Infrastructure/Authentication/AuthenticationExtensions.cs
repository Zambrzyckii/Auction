using System.Text;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.IdentityModel.Tokens;

namespace AuctionServer.Api.Infrastructure.Authentication;

public static class AuthenticationExtensions
{
    public static WebApplicationBuilder AddApiAuthentication(this WebApplicationBuilder builder)
    {
        builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer(options =>
            options.TokenValidationParameters = new TokenValidationParameters
            {
                ValidateIssuerSigningKey = true,
                IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(builder.Configuration["Jwt:Key"]!)),
                ValidIssuer = builder.Configuration["Jwt:Issuer"],
                ValidAudience = builder.Configuration["Jwt:Audience"]
            })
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
}
