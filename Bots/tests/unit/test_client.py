import asyncio
import json
from urllib.parse import parse_qsl
from uuid import UUID

import httpx
import pytest

from auction_bots.api.budget import LoginGate, TokenBucket
from auction_bots.api.client import (
    ApiUnavailable,
    BidInProgress,
    EmailTaken,
    GatewayClient,
    RateLimited,
    TokenEndpoint,
    Unauthorized,
    UsernameTaken,
)

USER_ID = "9a2b4c6d-8e0f-4a1b-9c3d-5e7f90123b03"
AUCTION_ID = UUID("3f1c7a6e-91d4-4a3f-8b1a-2e5d9c0f4b02")

TOKEN_PATH = "/auth/realms/auctionserver/protocol/openid-connect/token"
TOKEN_ENDPOINT = TokenEndpoint(TOKEN_PATH, "bots", "bots-client-secret")

BOT_BODY = {
    "email": "bot-000-abc123@bots.auction.local",
    "password": "secret-password-Aa1!",
    "username": "Kevin000abc",
    "name": "Kevin",
    "surname": "Mercer",
    "birthday": "1975-01-01",
}


class RecordedSleep:
    def __init__(self) -> None:
        self.calls: list[float] = []

    async def __call__(self, seconds: float) -> None:
        self.calls.append(seconds)


class FakeGate(LoginGate):
    def __init__(self) -> None:
        super().__init__(interval_s=0.0)
        self.waits = 0

    async def wait(self) -> None:
        self.waits += 1


def make_client(
    handler, sleep: RecordedSleep | None = None, gate: LoginGate | None = None
) -> GatewayClient:
    return GatewayClient(
        "http://gateway",
        TokenBucket(rate=10_000, burst=10_000),
        gate or FakeGate(),
        TOKEN_ENDPOINT,
        transport=httpx.MockTransport(handler),
        sleep=sleep or RecordedSleep(),
    )


async def test_429_waits_for_retry_after_at_most_three_times() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(429, headers={"Retry-After": "1"})

    sleep = RecordedSleep()
    client = make_client(handler, sleep=sleep)

    with pytest.raises(RateLimited):
        await client.place_bid("token", AUCTION_ID, 100)

    assert sleep.calls == [1.0, 1.0, 1.0]
    assert client.stats.rate_limited == 4


async def test_server_errors_back_off_1_2_4_then_raise() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(500)

    sleep = RecordedSleep()
    client = make_client(handler, sleep=sleep)

    with pytest.raises(ApiUnavailable):
        await client.get_auction(AUCTION_ID)

    assert sleep.calls == [1.0, 2.0, 4.0]


async def test_at_most_twenty_requests_are_in_flight() -> None:
    in_flight = 0
    peak = 0

    async def handler(request: httpx.Request) -> httpx.Response:
        nonlocal in_flight, peak
        in_flight += 1
        peak = max(peak, in_flight)
        await asyncio.sleep(0.01)
        in_flight -= 1
        return httpx.Response(200, json=[])

    client = make_client(handler)

    await asyncio.gather(*(client.get_inventory("token") for _ in range(60)))

    assert peak == 20


async def test_a_backoff_does_not_hold_a_place_in_flight() -> None:
    backing_off = 0
    everyone_backs_off = asyncio.Event()

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json=[]) if everyone_backs_off.is_set() else httpx.Response(500)

    async def sleep(seconds: float) -> None:
        nonlocal backing_off
        backing_off += 1
        if backing_off == 30:
            everyone_backs_off.set()
        await everyone_backs_off.wait()

    client = make_client(handler, sleep=sleep)
    calls = asyncio.gather(*(client.get_inventory("token") for _ in range(30)))

    assert await asyncio.wait_for(calls, timeout=2.0) == [[]] * 30


async def test_the_client_recovers_after_a_slow_gateway() -> None:
    delay_s = 0.1

    async def serve(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        try:
            while True:
                await reader.readuntil(b"\r\n\r\n")
                await asyncio.sleep(delay_s)
                writer.write(b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\n[]")
        except (asyncio.IncompleteReadError, ConnectionError):
            pass
        finally:
            writer.close()

    server = await asyncio.start_server(serve, "127.0.0.1", 0, backlog=512)
    port = server.sockets[0].getsockname()[1]
    client = GatewayClient(
        f"http://127.0.0.1:{port}",
        TokenBucket(rate=10_000, burst=10_000),
        FakeGate(),
        TOKEN_ENDPOINT,
        transport=httpx.AsyncHTTPTransport(limits=httpx.Limits(max_connections=25)),
        sleep=RecordedSleep(),
    )
    client._http.timeout = httpx.Timeout(0.05)

    slow = await asyncio.gather(
        *(client.get_inventory("token") for _ in range(100)), return_exceptions=True
    )
    delay_s = 0.0

    assert {type(result) for result in slow} == {ApiUnavailable}
    assert httpx.PoolTimeout not in {type(result.__cause__) for result in slow}
    assert await client.get_inventory("token") == []
    await client.aclose()
    server.close()


async def test_only_a_response_moves_the_last_response_time() -> None:
    now = 100.0
    answers: list[httpx.Response | None] = [None, httpx.Response(502), httpx.Response(200, json=[])]

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal now
        now += 10.0
        answer = answers.pop(0)
        if answer is None:
            raise httpx.ConnectError("")
        return answer

    seen: list[float] = []

    async def sleep(seconds: float) -> None:
        seen.append(client.stats.last_response_at)

    client = GatewayClient(
        "http://gateway",
        TokenBucket(rate=10_000, burst=10_000),
        FakeGate(),
        TOKEN_ENDPOINT,
        transport=httpx.MockTransport(handler),
        sleep=sleep,
        clock=lambda: now,
    )

    await client.get_inventory("token")

    assert seen == [100.0, 120.0]
    assert client.stats.last_response_at == 130.0


async def test_a_transport_error_logs_its_class(caplog: pytest.LogCaptureFixture) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.PoolTimeout("")

    client = make_client(handler)

    with pytest.raises(ApiUnavailable):
        await client.get_inventory("token")

    assert [record.error for record in caplog.records if hasattr(record, "error")] == [
        "PoolTimeout"
    ]


async def test_bid_in_progress_maps_to_its_own_error() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(409, json={"error": "Another bid is already being processed"})

    client = make_client(handler)

    with pytest.raises(BidInProgress):
        await client.place_bid("token", AUCTION_ID, 100)

    assert client.stats.conflicts == 1


async def test_username_taken_is_not_email_taken() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(409, json={"error": "This username is taken"})

    client = make_client(handler)

    with pytest.raises(UsernameTaken) as caught:
        await client.provision_bot("api-key", BOT_BODY)

    assert not isinstance(caught.value, EmailTaken)


async def test_401_maps_to_unauthorized() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(401)

    client = make_client(handler)

    with pytest.raises(Unauthorized):
        await client.get_inventory("stale-token")


async def test_money_is_sent_as_json_integers() -> None:
    captured: list[bytes] = []

    def handler(request: httpx.Request) -> httpx.Response:
        captured.append(request.content)
        return httpx.Response(200)

    client = make_client(handler)

    await client.add_funds("token", 1500)

    payload = json.loads(captured[0])
    assert payload == {"amount": 1500}
    assert isinstance(payload["amount"], int)
    assert b'"1500"' not in captured[0]


async def test_provisioning_goes_through_the_login_gate() -> None:
    seen_keys: list[str | None] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen_keys.append(request.headers.get("X-Api-Key"))
        return httpx.Response(201, json={"publicUserId": USER_ID})

    gate = FakeGate()
    client = make_client(handler, gate=gate)

    user_id = await client.provision_bot("api-key", BOT_BODY)

    assert gate.waits == 1
    assert seen_keys == ["api-key"]
    assert user_id == UUID(USER_ID)


async def test_login_posts_a_password_grant_to_the_token_endpoint() -> None:
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        grant = {"access_token": "keycloak-jwt", "expires_in": 86400, "token_type": "Bearer"}
        return httpx.Response(200, json=grant)

    gate = FakeGate()
    client = make_client(handler, gate=gate)

    response = await client.login("bot-000-abc123@bots.auction.local", "secret-password-Aa1!")

    request = seen[0]
    form = dict(parse_qsl(request.content.decode()))
    assert response.token == "keycloak-jwt"
    assert gate.waits == 1
    assert request.method == "POST"
    assert request.url.path == TOKEN_PATH
    assert request.headers["Content-Type"] == "application/x-www-form-urlencoded"
    assert form == {
        "grant_type": "password",
        "client_id": "bots",
        "client_secret": "bots-client-secret",
        "username": "bot-000-abc123@bots.auction.local",
        "password": "secret-password-Aa1!",
    }


async def test_login_with_a_refused_grant_maps_to_unauthorized() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        refusal = {"error": "invalid_grant", "error_description": "Invalid user credentials"}
        return httpx.Response(401, json=refusal)

    client = make_client(handler)

    with pytest.raises(Unauthorized, match="invalid_grant"):
        await client.login("bot-000-abc123@bots.auction.local", "wrong-password")


async def test_login_backs_off_while_the_token_endpoint_is_down() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(502)

    sleep = RecordedSleep()
    client = make_client(handler, sleep=sleep)

    with pytest.raises(ApiUnavailable):
        await client.login("bot-000-abc123@bots.auction.local", "secret-password-Aa1!")

    assert sleep.calls == [1.0, 2.0, 4.0]


def test_the_client_secret_is_absent_from_repr() -> None:
    assert "bots-client-secret" not in repr(TOKEN_ENDPOINT)
