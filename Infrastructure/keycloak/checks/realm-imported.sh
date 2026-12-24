#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")/../../.."
source Infrastructure/keycloak/checks/lib.sh

kcadm get realms/auctionserver --fields realm | grep auctionserver
