namespace AuctionServer.Api.Infrastructure.Authentication;

public sealed class OidcOptions
{
    public bool Enabled { get; init; }
    public string Authority { get; init; } = string.Empty;
    public string Audience { get; init; } = string.Empty;
    public string MetadataAddress { get; init; } = string.Empty;
    public string AdminAddress { get; init; } = string.Empty;
    public string TokenAddress { get; init; } = string.Empty;
    public string RevocationAddress { get; init; } = string.Empty;
    public string AdminClientId { get; init; } = string.Empty;
    public string AdminClientSecret { get; init; } = string.Empty;
    public string LoginClientId { get; init; } = string.Empty;
    public string LoginClientSecret { get; init; } = string.Empty;
    public bool ImportUsersOnStartup { get; init; }

    public static OidcOptions Load(IConfiguration configuration)
    {
        var options = configuration.GetSection("Oidc").Get<OidcOptions>() ?? new OidcOptions();

        if (!options.Enabled) return options;

        if (!IsHttpUrl(options.Authority))
            throw new InvalidOperationException(
                $"Oidc:Authority must be an absolute http or https url when Oidc is enabled, got '{options.Authority}'");
        if (string.IsNullOrWhiteSpace(options.Audience))
            throw new InvalidOperationException("Oidc:Audience must not be empty when Oidc is enabled");
        if (!IsHttpUrl(options.MetadataAddress))
            throw new InvalidOperationException(
                $"Oidc:MetadataAddress must be an absolute http or https url when Oidc is enabled, got '{options.MetadataAddress}'");
        if (!IsHttpUrl(options.AdminAddress))
            throw new InvalidOperationException(
                $"Oidc:AdminAddress must be an absolute http or https url when Oidc is enabled, got '{options.AdminAddress}'");
        if (!IsHttpUrl(options.TokenAddress))
            throw new InvalidOperationException(
                $"Oidc:TokenAddress must be an absolute http or https url when Oidc is enabled, got '{options.TokenAddress}'");
        if (!IsHttpUrl(options.RevocationAddress))
            throw new InvalidOperationException(
                $"Oidc:RevocationAddress must be an absolute http or https url when Oidc is enabled, got '{options.RevocationAddress}'");
        if (string.IsNullOrWhiteSpace(options.AdminClientId))
            throw new InvalidOperationException("Oidc:AdminClientId must not be empty when Oidc is enabled");
        if (string.IsNullOrWhiteSpace(options.AdminClientSecret))
            throw new InvalidOperationException("Oidc:AdminClientSecret must not be empty when Oidc is enabled");
        if (string.IsNullOrWhiteSpace(options.LoginClientId))
            throw new InvalidOperationException("Oidc:LoginClientId must not be empty when Oidc is enabled");
        if (string.IsNullOrWhiteSpace(options.LoginClientSecret))
            throw new InvalidOperationException("Oidc:LoginClientSecret must not be empty when Oidc is enabled");

        return options;
    }

    private static bool IsHttpUrl(string value) =>
        Uri.TryCreate(value, UriKind.Absolute, out var url) && url.Scheme is "http" or "https";
}
