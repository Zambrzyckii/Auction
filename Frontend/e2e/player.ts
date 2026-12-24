import { Page, Response, expect } from '@playwright/test';

export const EMAIL = process.env['E2E_EMAIL'] ?? '';
export const PASSWORD = process.env['E2E_PASSWORD'] ?? '';

const REALM_PATH = '/auth/realms/auctionserver';

export function walletAnswer(page: Page): Promise<Response> {
  return page.waitForResponse(
    (response) => response.url().includes('/api/wallets/') && response.status() === 200,
  );
}

export async function logIn(page: Page): Promise<Response> {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Log in' }).click();
  await page.locator('input[name="username"]').fill(EMAIL);
  await page.locator('input[name="password"]').fill(PASSWORD);
  const wallet = walletAnswer(page);
  await page.locator('#kc-form-login [type="submit"]').click();
  await page.waitForURL('**/hub');
  return wallet;
}

export async function expectKeycloakToken(wallet: Response): Promise<void> {
  const header = await wallet.request().headerValue('authorization');
  const token = header?.replace('Bearer ', '') ?? '';
  const payload = Buffer.from(token.split('.')[1] ?? '', 'base64url').toString();
  expect(JSON.parse(payload).iss).toContain(REALM_PATH);
}

export async function expectLoggedIn(page: Page): Promise<void> {
  await expect(page).toHaveURL(/\/hub$/);
  await expect(page.locator('.who')).toHaveText(EMAIL);
}
