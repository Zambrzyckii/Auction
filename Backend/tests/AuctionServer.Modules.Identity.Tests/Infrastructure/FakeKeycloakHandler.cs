using System.Net;
using System.Text;

namespace AuctionServer.Modules.Identity.Tests.Infrastructure;

internal sealed class FakeKeycloakHandler : HttpMessageHandler
{
    private readonly Queue<Func<CancellationToken, Task<HttpResponseMessage>>> _responses = new();

    public List<RecordedRequest> Recorded { get; } = [];

    public void Enqueue(HttpStatusCode status, string json = "") =>
        _responses.Enqueue(_ => Task.FromResult(Answer(status, json)));

    public void EnqueueFailure(Exception failure) =>
        _responses.Enqueue(_ => Task.FromException<HttpResponseMessage>(failure));

    public void EnqueueNoAnswer() => _responses.Enqueue(NeverAnswerAsync);

    private static HttpResponseMessage Answer(HttpStatusCode status, string json) =>
        new(status) { Content = new StringContent(json, Encoding.UTF8, "application/json") };

    private static async Task<HttpResponseMessage> NeverAnswerAsync(CancellationToken cancellationToken)
    {
        await Task.Delay(Timeout.InfiniteTimeSpan, cancellationToken);
        return Answer(HttpStatusCode.OK, string.Empty);
    }

    protected override async Task<HttpResponseMessage> SendAsync(
        HttpRequestMessage request, CancellationToken cancellationToken)
    {
        var body = request.Content is null
            ? string.Empty
            : await request.Content.ReadAsStringAsync(cancellationToken);
        Recorded.Add(new RecordedRequest(request.Method, request.RequestUri!, request.Headers.Authorization, body));

        return await _responses.Dequeue()(cancellationToken);
    }
}
