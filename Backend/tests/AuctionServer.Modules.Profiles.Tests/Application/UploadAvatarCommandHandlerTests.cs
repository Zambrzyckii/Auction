using System.Security.Cryptography;
using AuctionServer.Modules.Profiles.Application.Command.UploadAvatar;
using AuctionServer.Modules.Profiles.Application.Options;
using AuctionServer.Modules.Profiles.Domain.Exceptions;
using AuctionServer.Modules.Profiles.Tests.Application.Fakes;
using AuctionServer.Modules.Profiles.Tests.IntegrationTests;

namespace AuctionServer.Modules.Profiles.Tests.Application;

public class UploadAvatarCommandHandlerTests
{
    private const int MaxBytes = 16;

    private readonly InMemoryProfilesRepository _repository = new();
    private readonly FakeAvatarStorage _storage = new();

    private static byte[] PngOfLength(int length)
    {
        byte[] signature = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];
        var payload = new byte[length];
        signature.CopyTo(payload, 0);
        return payload;
    }

    private UploadAvatarCommandHandler CreateHandler() => new(_repository, _storage, new ProfilesOptions(
        new AvatarOptions(MaxBytes),
        new InviteOptions(TimeSpan.FromMinutes(15)),
        new StorageOptions("http://localhost:8333", "avatars", true)));

    [Fact]
    public async Task Handle_WithEmptyPayload_ShouldThrowInvalidAvatarAndTouchNothing()
    {
        var profile = _repository.AddNewProfile();

        await Assert.ThrowsAsync<ProfilesExceptions.InvalidAvatarException>(() =>
            CreateHandler().Handle(new UploadAvatarCommand(profile.UserId, []), CancellationToken.None));

        Assert.Equal(0, _storage.PutCalls);
        Assert.Equal(0, _repository.SaveCalls);
    }

    [Fact]
    public async Task Handle_WithPayloadOneByteOverLimit_ShouldThrowInvalidAvatar()
    {
        var profile = _repository.AddNewProfile();

        await Assert.ThrowsAsync<ProfilesExceptions.InvalidAvatarException>(() =>
            CreateHandler().Handle(
                new UploadAvatarCommand(profile.UserId, PngOfLength(MaxBytes + 1)), CancellationToken.None));

        Assert.Equal(0, _storage.PutCalls);
    }

    [Fact]
    public async Task Handle_WithPayloadExactlyAtLimit_ShouldStoreAvatar()
    {
        var profile = _repository.AddNewProfile();
        var payload = PngOfLength(MaxBytes);

        await CreateHandler().Handle(new UploadAvatarCommand(profile.UserId, payload), CancellationToken.None);

        Assert.Equal(payload, _storage.Objects[profile.UserId].Payload);
    }

    [Fact]
    public async Task Handle_WithNonImagePayload_ShouldThrowInvalidAvatarAndLeaveProfileUntouched()
    {
        var profile = _repository.AddNewProfile();
        var versionBefore = profile.Version;

        await Assert.ThrowsAsync<ProfilesExceptions.InvalidAvatarException>(() =>
            CreateHandler().Handle(
                new UploadAvatarCommand(profile.UserId, "not an image"u8.ToArray()), CancellationToken.None));

        Assert.Equal(0, _storage.PutCalls);
        Assert.Null(profile.AvatarHash);
        Assert.Equal(versionBefore, profile.Version);
    }

    [Fact]
    public async Task Handle_WithValidPng_ShouldStoreObjectAndRecordSha256HashAndContentType()
    {
        var profile = _repository.AddNewProfile();
        var payload = PngOfLength(12);

        await CreateHandler().Handle(new UploadAvatarCommand(profile.UserId, payload), CancellationToken.None);

        Assert.Equal("image/png", _storage.Objects[profile.UserId].ContentType);
        Assert.Equal("image/png", profile.AvatarContentType);
        Assert.Equal(Convert.ToHexStringLower(SHA256.HashData(payload)), profile.AvatarHash);
        Assert.NotNull(profile.AvatarUpdatedOn);
        Assert.Equal(1, _repository.SaveCalls);
    }

    [Fact]
    public async Task Handle_WhenProfileDoesNotExist_ShouldThrowNotFoundBeforeWritingToStorage()
    {
        await Assert.ThrowsAsync<ProfilesExceptions.ProfileNotFoundException>(() =>
            CreateHandler().Handle(new UploadAvatarCommand(Guid.NewGuid(), PngOfLength(12)), CancellationToken.None));

        Assert.Equal(0, _storage.PutCalls);
    }

    [Fact]
    public async Task Handle_WhenStorageIsUnavailable_ShouldNotUpdateProfile()
    {
        var profile = _repository.AddNewProfile();
        _storage.FailOnPut = true;

        await Assert.ThrowsAsync<ProfilesExceptions.AvatarStorageUnavailableException>(() =>
            CreateHandler().Handle(new UploadAvatarCommand(profile.UserId, PngOfLength(12)), CancellationToken.None));

        Assert.Null(profile.AvatarHash);
        Assert.Equal(0, _repository.SaveCalls);
    }
}
