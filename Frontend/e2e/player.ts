import { Page, Response, expect } from '@playwright/test';

export const EMAIL = process.env['E2E_EMAIL'] ?? '';
export const PASSWORD = process.env['E2E_PASSWORD'] ?? '';

const REALM_PATH = '/auth/realms/auctionserver';
const TOKEN_PATH = `${REALM_PATH}/protocol/openid-connect/token`;

export function walletAnswer(page: Page): Promise<Response> {
  return page.waitForResponse(
    (response) => response.url().includes('/api/wallets/') && response.status() === 200,
  );
}

export function renewalAnswer(page: Page): Promise<Response> {
  return page.waitForResponse((response) => isRenewal(response));
}

export function isRenewal(response: Response): boolean {
  const body = response.request().postData() ?? '';
  return response.url().endsWith(TOKEN_PATH) && body.includes('grant_type=refresh_token');
}

export async function openKeycloakForm(page: Page): Promise<void> {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.locator('input[name="password"]')).toBeVisible();
}

export async function submitKeycloakForm(page: Page, password: string): Promise<Response> {
  await page.locator('input[name="password"]').fill(password);
  const wallet = walletAnswer(page);
  await page.locator('#kc-form-login [type="submit"]').click();
  await page.waitForURL('**/hub');
  return wallet;
}

export async function logIn(page: Page): Promise<Response> {
  await openKeycloakForm(page);
  await page.locator('input[name="username"]').fill(EMAIL);
  return submitKeycloakForm(page, PASSWORD);
}

export async function expectKeycloakToken(wallet: Response): Promise<void> {
  const header = await wallet.request().headerValue('authorization');
  const token = header?.replace('Bearer ', '') ?? '';
  const payload = Buffer.from(token.split('.')[1] ?? '', 'base64url').toString();
  expect(JSON.parse(payload).iss).toContain(REALM_PATH);
}

export async function expectLoggedIn(page: Page, email = EMAIL): Promise<void> {
  await expect(page).toHaveURL(/\/hub$/);
  await expect(page.locator('.who')).toHaveText(email);
}

export function storedToken(page: Page): Promise<string | null> {
  return page.evaluate(() => window.localStorage.getItem('auction.token'));
}

export async function expireAccessToken(page: Page): Promise<void> {
  const aged = await page.evaluate(() => {
    let count = 0;
    for (let index = 0; index < window.localStorage.length; index++) {
      const key = window.localStorage.key(index) ?? '';
      const raw = window.localStorage.getItem(key) ?? '';
      if (!raw.includes('access_token_expires_at')) continue;
      const data = JSON.parse(raw);
      data.access_token_expires_at = Date.now() - 1000;
      window.localStorage.setItem(key, JSON.stringify(data));
      count += 1;
    }
    return count;
  });
  expect(aged).toBe(1);
}
