using AuctionServer.Api.Infrastructure.UserImport;
using AuctionServer.Modules.Identity.Application.Commands.ImportUsers;
using AuctionServer.Modules.Identity.Domain.Exceptions;
using MediatR;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Testing;

namespace AuctionServer.Api.Tests.UserImport;

public class UserImporterTests
{
    private static async Task<FakeLogger<UserImporter>> RunAsync(Func<UserImportReportDto> answer)
    {
        var services = new ServiceCollection();
        services.AddSingleton<ISender>(new StubSender(answer));
        var logger = new FakeLogger<UserImporter>();
        using var importer = new UserImporter(services.BuildServiceProvider(), logger);

        await importer.StartAsync(CancellationToken.None);
        await importer.ExecuteTask!;

        return logger;
    }

    [Fact]
    public async Task ExecuteAsync_WhenEveryUserIsHandled_ShouldLogTheCountsOnce()
    {
        var logger = await RunAsync(() => new UserImportReportDto(2, 3, [], []));

        var record = Assert.Single(logger.Collector.GetSnapshot());
        Assert.Equal(LogLevel.Information, record.Level);
        Assert.Contains("2 imported, 3 already present, 0 conflicting and 0 rejected", record.Message);
    }

    [Fact]
    public async Task ExecuteAsync_WhenUsersNeedAttention_ShouldWarnWithTheirPublicUserIds()
    {
        var conflicting = Guid.NewGuid();
        var rejected = Guid.NewGuid();

        var logger = await RunAsync(() => new UserImportReportDto(0, 0, [conflicting], [rejected]));

        var warnings = logger.Collector.GetSnapshot().Where(record => record.Level == LogLevel.Warning).ToList();
        Assert.Equal(2, warnings.Count);
        Assert.Contains(warnings, record => record.Message.Contains(conflicting.ToString()));
        Assert.Contains(warnings, record => record.Message.Contains(rejected.ToString()));
    }

    [Fact]
    public async Task ExecuteAsync_WhenTheDirectoryIsUnavailable_ShouldLogTheErrorInsteadOfFailing()
    {
        var logger = await RunAsync(() => throw new IdentityException.UserDirectoryUnavailableException());

        var record = Assert.Single(logger.Collector.GetSnapshot());
        Assert.Equal(LogLevel.Error, record.Level);
        Assert.IsType<IdentityException.UserDirectoryUnavailableException>(record.Exception);
    }

    private sealed class StubSender(Func<UserImportReportDto> answer) : ISender
    {
        public Task<TResponse> Send<TResponse>(IRequest<TResponse> request, CancellationToken cancellationToken = default) =>
            Task.FromResult((TResponse)(object)answer());

        public Task Send<TRequest>(TRequest request, CancellationToken cancellationToken = default) where TRequest : IRequest =>
            throw new NotSupportedException();

        public Task<object?> Send(object request, CancellationToken cancellationToken = default) =>
            throw new NotSupportedException();

        public IAsyncEnumerable<TResponse> CreateStream<TResponse>(
            IStreamRequest<TResponse> request, CancellationToken cancellationToken = default) =>
            throw new NotSupportedException();

        public IAsyncEnumerable<object?> CreateStream(object request, CancellationToken cancellationToken = default) =>
            throw new NotSupportedException();
    }
}
