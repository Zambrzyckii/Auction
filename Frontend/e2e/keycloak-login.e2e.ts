import { expect, test } from '@playwright/test';
import {
  PASSWORD,
  expectKeycloakToken,
  expectLoggedIn,
  expireAccessToken,
  isRenewal,
  logIn,
  openKeycloakForm,
  renewalAnswer,
  storedToken,
  submitKeycloakForm,
  walletAnswer,
} from './player';
import { followTrail, printTrailOnFailure, reportStorage } from './trail';

let trail: string[];

test.beforeEach(async ({ page, context }) => {
  trail = [];
  await reportStorage(context);
  followTrail(page, trail, 'tab 1');
});

test.afterEach(({}, testInfo) => {
  printTrailOnFailure(trail, testInfo);
});

test('a player logs in, returns and logs out', async ({ page, context }) => {
  await test.step('logs in through Keycloak and the api accepts the token', async () => {
    const wallet = await logIn(page);

    await expectKeycloakToken(wallet);
    await expectLoggedIn(page);
  });

  await test.step('stays logged in after a reload', async () => {
    const wallet = walletAnswer(page);
    await page.reload();

    await expectKeycloakToken(await wallet);
    await expectLoggedIn(page);
  });

  await test.step('stays logged in when the access token has expired', async () => {
    const before = await storedToken(page);
    await expireAccessToken(page);

    const renewal = renewalAnswer(page);
    await page.reload();

    expect((await renewal).status()).toBe(200);
    await expect.poll(() => storedToken(page)).not.toBe(before);
    await expectLoggedIn(page);
  });

  await test.step('stays logged in when two tabs return with an expired token', async () => {
    const second = await context.newPage();
    followTrail(second, trail, 'tab 2');
    await second.goto('/hub');
    await expectLoggedIn(second);
    const refused: number[] = [];
    context.on('response', (response) => {
      if (isRenewal(response) && response.status() !== 200) refused.push(response.status());
    });

    for (let round = 1; round <= 12; round++) {
      trail.push(`round ${round}`);
      const before = await storedToken(page);
      await expireAccessToken(page);

      await Promise.all([page.reload(), second.reload()]);

      await expect.poll(() => storedToken(page)).not.toBe(before);
      expect(await storedToken(page)).not.toBeNull();
      await page.reload();
      await second.reload();
      await expectLoggedIn(page);
      await expectLoggedIn(second);
      expect(refused).toEqual([]);
      await page.waitForTimeout(1200);
    }
    await second.close();
  });

  await test.step('logging out ends the Keycloak session too', async () => {
    await page.locator('.hub-top .out').click();
    await page.waitForURL('**/welcome');

    expect(await storedToken(page)).toBeNull();
    await openKeycloakForm(page);
  });
});

test('a new player registers and finds the email filled in at Keycloak', async ({ page }) => {
  const email = 'ci.browser.new@players.test';
  const answers = [email, 'ci-browser-new', 'Ci', 'Browser', PASSWORD, '2000-01-01'];
  await page.goto('/register');
  const fields = page.locator('form input');
  for (const [index, answer] of answers.entries()) {
    await fields.nth(index).fill(answer);
  }

  await page.getByRole('button', { name: 'Register' }).click();

  await expect(page.locator('input[name="username"]')).toHaveValue(email);
  await submitKeycloakForm(page, PASSWORD);
  await expectLoggedIn(page, email);
});
