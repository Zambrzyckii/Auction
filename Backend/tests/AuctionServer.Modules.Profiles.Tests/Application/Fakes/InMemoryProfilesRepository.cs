using AuctionServer.Modules.Profiles.Application.Interfaces;
using AuctionServer.Modules.Profiles.Domain.Entities;
using AuctionServer.Modules.Profiles.Domain.Enums;
using AuctionServer.Modules.Profiles.Domain.Exceptions;

namespace AuctionServer.Modules.Profiles.Tests.Application.Fakes;

public sealed class InMemoryProfilesRepository : IProfilesRepository
{
    public List<UserProfile> Profiles { get; } = [];
    public List<Friendship> Friendships { get; } = [];
    public List<WarehouseInvite> Invites { get; } = [];
    public Dictionary<Guid, int> AcceptedCountOverrides { get; } = [];
    public List<DateTime> PurgeThresholds { get; } = [];
    public List<Guid> AppliedEventIds { get; } = [];
    public DateTime? ActiveInvitesThreshold { get; private set; }
    public string? SearchedPrefix { get; private set; }
    public int SearchedLimit { get; private set; }
    public int SaveCalls { get; private set; }
    public List<ProfileSummaryEntry> SummaryRows { get; } = [];
    public List<WarehouseInviteEntry> ActiveInviteRows { get; } = [];
    public List<FriendEntry> AcceptedFriendRows { get; } = [];
    public List<PendingFriendEntry> PendingRows { get; } = [];

    public UserProfile AddNewProfile(string username = "player")
    {
        var profile = UserProfile.Create(Guid.NewGuid(), username, DateTime.UtcNow);
        Profiles.Add(profile);
        return profile;
    }

    public Task<UserProfile> GetProfileAsync(Guid userId, CancellationToken token) =>
        Task.FromResult(Profiles.SingleOrDefault(p => p.UserId == userId)
            ?? throw new ProfilesExceptions.ProfileNotFoundException());

    public Task<UserProfile?> FindProfileReadOnlyAsync(Guid userId, CancellationToken token) =>
        Task.FromResult(Profiles.SingleOrDefault(p => p.UserId == userId));

    public async Task ApplyOnceAsync(Guid eventId, Func<Task> change, CancellationToken token)
    {
        if (AppliedEventIds.Contains(eventId)) return;
        await change();
        AppliedEventIds.Add(eventId);
    }

    public void AddProfile(UserProfile profile) => Profiles.Add(profile);

    public Task SaveChangesAsync(CancellationToken token)
    {
        SaveCalls++;
        return Task.CompletedTask;
    }

    public Task<Friendship?> FindFriendshipAsync(Guid userLowId, Guid userHighId, CancellationToken token) =>
        Task.FromResult(Friendships.SingleOrDefault(f => f.UserLowId == userLowId && f.UserHighId == userHighId));

    public Task<Friendship> GetFriendshipAsync(Guid publicFriendshipId, CancellationToken token) =>
        Task.FromResult(Friendships.SingleOrDefault(f => f.PublicFriendshipId == publicFriendshipId)
            ?? throw new ProfilesExceptions.FriendRequestNotFoundException());

    public Task<int> CountAcceptedFriendshipsAsync(Guid userId, CancellationToken token) =>
        Task.FromResult(AcceptedCountOverrides.TryGetValue(userId, out var count)
            ? count
            : Friendships.Count(f => f.Status == FriendshipStatus.Accepted && f.Involves(userId)));

    public Task AddFriendshipAsync(Friendship friendship, CancellationToken token)
    {
        Friendships.Add(friendship);
        return Task.CompletedTask;
    }

    public Task RemoveFriendshipAsync(Friendship friendship, CancellationToken token)
    {
        Friendships.Remove(friendship);
        return Task.CompletedTask;
    }

    public Task RemoveFriendshipWithPairInvitesAsync(Friendship friendship, CancellationToken token)
    {
        Friendships.Remove(friendship);
        Invites.RemoveAll(i => friendship.Involves(i.InviterId) && friendship.Involves(i.InviteeId));
        return Task.CompletedTask;
    }

    public Task<List<FriendEntry>> GetAcceptedFriendsAsync(Guid userId, CancellationToken token) =>
        Task.FromResult(AcceptedFriendRows.ToList());

    public Task<List<PendingFriendEntry>> GetPendingFriendshipsAsync(Guid userId, CancellationToken token) =>
        Task.FromResult(PendingRows.ToList());

    public Task<List<WarehouseInviteEntry>> GetActiveWarehouseInvitesAsync(
        Guid inviteeId, DateTime threshold, CancellationToken token)
    {
        ActiveInvitesThreshold = threshold;
        return Task.FromResult(ActiveInviteRows.ToList());
    }

    public Task<int> PurgeExpiredWarehouseInvitesAsync(DateTime threshold, CancellationToken token)
    {
        PurgeThresholds.Add(threshold);
        return Task.FromResult(0);
    }

    public Task AddWarehouseInviteAsync(WarehouseInvite invite, CancellationToken token)
    {
        Invites.Add(invite);
        return Task.CompletedTask;
    }

    public Task<WarehouseInvite?> FindWarehouseInviteAsync(Guid inviteId, CancellationToken token) =>
        Task.FromResult(Invites.SingleOrDefault(i => i.Id == inviteId));

    public Task RemoveWarehouseInviteAsync(WarehouseInvite invite, CancellationToken token)
    {
        Invites.Remove(invite);
        return Task.CompletedTask;
    }

    public Task<List<ProfileSummaryEntry>> GetProfileSummariesAsync(
        IReadOnlyList<Guid> userIds, CancellationToken token) =>
        Task.FromResult(SummaryRows.ToList());

    public Task<List<ProfileSummaryEntry>> SearchProfileSummariesAsync(
        string prefix, int limit, CancellationToken token)
    {
        SearchedPrefix = prefix;
        SearchedLimit = limit;
        return Task.FromResult(SummaryRows.ToList());
    }
}
