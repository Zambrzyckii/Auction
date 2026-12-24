import asyncio
import os
import random

from auction_bots.api.budget import LoginGate, TokenBucket
from auction_bots.api.client import GatewayClient, TokenEndpoint
from auction_bots.app import _config_path
from auction_bots.config import load_settings
from auction_bots.fleet.identity import derive_identity
from auction_bots.fleet.persona import sample_persona
from auction_bots.secrets import read_secret


async def main() -> None:
    settings = load_settings(_config_path(), os.environ)
    api_key = read_secret(settings.secrets.api_key_file)
    client_secret = read_secret(settings.secrets.oidc_client_secret_file)
    endpoint = TokenEndpoint(settings.oidc.token_path, settings.oidc.client_id, client_secret)
    api = GatewayClient(settings.gateway.url, TokenBucket(5, 5), LoginGate(0.0), endpoint)
    persona = sample_persona(0, random.Random(settings.fleet.seed), settings)
    identity = derive_identity(0, api_key, persona, birthday=settings.persona.birthday)
    token = (await api.login(identity.email, identity.password)).token
    items = await api.get_inventory(token)
    print(f"the api accepted a Keycloak token of bot 000 and listed {len(items)} items")


asyncio.run(main())
