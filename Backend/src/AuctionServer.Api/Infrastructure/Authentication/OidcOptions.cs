namespace AuctionServer.Api.Infrastructure.Authentication;

public sealed class OidcOptions
{
    public bool Enabled { get; init; }
    public string Authority { get; init; } = string.Empty;
    public string MetadataAddress { get; init; } = string.Empty;
    public string AdminClientId { get; init; } = string.Empty;
    public string AdminClientSecret { get; init; } = string.Empty;

    public static OidcOptions Load(IConfiguration configuration)
    {
        var options = configuration.GetSection("Oidc").Get<OidcOptions>() ?? new OidcOptions();

        if (!options.Enabled) return options;

        if (!IsHttpUrl(options.Authority))
            throw new InvalidOperationException(
                $"Oidc:Authority must be an absolute http or https url when Oidc is enabled, got '{options.Authority}'");
        if (!IsHttpUrl(options.MetadataAddress))
            throw new InvalidOperationException(
                $"Oidc:MetadataAddress must be an absolute http or https url when Oidc is enabled, got '{options.MetadataAddress}'");
        if (string.IsNullOrWhiteSpace(options.AdminClientId))
            throw new InvalidOperationException("Oidc:AdminClientId must not be empty when Oidc is enabled");
        if (string.IsNullOrWhiteSpace(options.AdminClientSecret))
            throw new InvalidOperationException("Oidc:AdminClientSecret must not be empty when Oidc is enabled");

        return options;
    }

    private static bool IsHttpUrl(string value) =>
        Uri.TryCreate(value, UriKind.Absolute, out var url) && url.Scheme is "http" or "https";
}
