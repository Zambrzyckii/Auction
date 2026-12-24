import { test } from '@playwright/test';
import { expectKeycloakToken, expectLoggedIn, logIn, walletAnswer } from './player';
import { followTrail, printTrailOnFailure } from './trail';

let trail: string[];

test.beforeEach(({ page }) => {
  trail = followTrail(page);
});

test.afterEach(({}, testInfo) => {
  printTrailOnFailure(trail, testInfo);
});

test('a player logs in through Keycloak and the api accepts the token', async ({ page }) => {
  const wallet = await logIn(page);

  await expectKeycloakToken(wallet);
  await expectLoggedIn(page);
});

test('a reload keeps the player logged in', async ({ page }) => {
  await logIn(page);

  const wallet = walletAnswer(page);
  await page.reload();

  await expectKeycloakToken(await wallet);
  await expectLoggedIn(page);
});
