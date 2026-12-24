using AuctionServer.Modules.Identity.Application.Commands.ImportUsers;
using MediatR;

namespace AuctionServer.Api.Infrastructure.UserImport;

public sealed class UserImporter(IServiceProvider serviceProvider, ILogger<UserImporter> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try
        {
            await ImportAsync(stoppingToken);
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
            return;
        }
        catch (Exception e)
        {
            logger.LogError(e, "Importing users into the user directory failed");
        }
    }

    private async Task ImportAsync(CancellationToken token)
    {
        using var scope = serviceProvider.CreateScope();
        var sender = scope.ServiceProvider.GetRequiredService<ISender>();

        var report = await sender.Send(new ImportUsersCommand(), token);

        logger.LogInformation(
            "User import finished with {Imported} imported, {AlreadyPresent} already present, {Conflicting} conflicting and {Rejected} rejected",
            report.Imported, report.AlreadyPresent, report.Conflicting.Count, report.Rejected.Count);

        if (report.Conflicting.Count > 0)
            logger.LogWarning("Users whose email belongs to another directory account: {PublicUserIds}", report.Conflicting);

        if (report.Rejected.Count > 0)
            logger.LogWarning("Users the directory rejected: {PublicUserIds}", report.Rejected);
    }
}
