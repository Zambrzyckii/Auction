using System.Security.Claims;
using System.Text;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;

namespace AuctionServer.Api.Infrastructure.Authentication;

public static class AuthenticationExtensions
{
    public const string LegacyScheme = "Legacy";
    public const string OidcScheme = "Oidc";

    private const string BearerPrefix = "Bearer ";

    public static WebApplicationBuilder AddApiAuthentication(this WebApplicationBuilder builder)
    {
        var oidc = OidcOptions.Load(builder.Configuration);

        var authentication = builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
            .AddPolicyScheme(JwtBearerDefaults.AuthenticationScheme, null, options =>
                options.ForwardDefaultSelector = context => SelectScheme(context.Request, oidc))
            .AddJwtBearer(LegacyScheme, options =>
                options.TokenValidationParameters = new TokenValidationParameters
                {
                    ValidateIssuerSigningKey = true,
                    IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(builder.Configuration["Jwt:Key"]!)),
                    ValidIssuer = builder.Configuration["Jwt:Issuer"],
                    ValidAudience = builder.Configuration["Jwt:Audience"]
                })
            .AddScheme<ApiKeyAuthenticationOptions, ApiKeyAuthenticationHandler>(
                ApiKeyAuthenticationOptions.SchemeName, options => options.ApiKey = builder.Configuration["Bots:ApiKey"]);

        if (oidc.Enabled)
            authentication.AddJwtBearer(OidcScheme, options =>
                ConfigureOidc(options, oidc, builder.Configuration["Jwt:Audience"]));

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

    private static string SelectScheme(HttpRequest request, OidcOptions oidc)
    {
        var authorization = request.Headers.Authorization.ToString();
        if (!oidc.Enabled || !authorization.StartsWith(BearerPrefix, StringComparison.OrdinalIgnoreCase))
            return LegacyScheme;

        try
        {
            var issuer = new JsonWebToken(authorization[BearerPrefix.Length..].Trim()).Issuer;
            return issuer == oidc.Authority ? OidcScheme : LegacyScheme;
        }
        catch (Exception exception) when (exception is ArgumentException or SecurityTokenException)
        {
            return LegacyScheme;
        }
    }

    private static void ConfigureOidc(JwtBearerOptions options, OidcOptions oidc, string? audience)
    {
        // The keys come from the internal http address, the issuer stays the public one.
        options.MetadataAddress = oidc.MetadataAddress;
        options.RequireHttpsMetadata = false;
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidIssuer = oidc.Authority,
            ValidAudience = audience
        };

        // .NET maps both sub and nameid to NameIdentifier, and only nameid holds the PublicUserId.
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
