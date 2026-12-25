using System.Net.Http.Headers;

namespace AuctionServer.Modules.Identity.Tests.Infrastructure;

internal sealed record RecordedRequest(HttpMethod Method, Uri Address, AuthenticationHeaderValue? Authorization, string Body);
