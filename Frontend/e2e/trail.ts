import { BrowserContext, Page, TestInfo } from '@playwright/test';

const TOKEN_PATH = '/protocol/openid-connect/token';
const STARTED = Date.now();

export function followTrail(page: Page, trail: string[], tab: string): void {
  const note = (line: string): void => {
    trail.push(`${String(Date.now() - STARTED).padStart(6)} ms ${tab} ${line}`);
  };
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) note(`page ${pathOf(frame.url())}`);
  });
  page.on('response', (response) => {
    const request = response.request();
    const grant = grantOf(request.postData());
    if (grant !== null) {
      note(`token ${grant} ${response.status()}`);
    } else if (response.status() >= 400) {
      note(`${response.status()} ${request.method()} ${pathOf(response.url())}`);
    }
  });
  page.on('requestfailed', (request) => {
    if (request.url().endsWith(TOKEN_PATH)) {
      note(`token ${grantOf(request.postData())} dropped, ${request.failure()?.errorText}`);
    }
  });
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') {
      note(`console ${message.type()} ${message.text()}`);
    }
  });
  page.on('pageerror', (error) => note(`error ${error.message}`));
}

export async function reportStorage(context: BrowserContext): Promise<void> {
  await context.addInitScript(() => {
    const mark = (text: unknown): string => {
      if (typeof text !== 'string' || text === '') return 'none';
      let total = 0;
      for (const ch of text) total = (total * 31 + ch.charCodeAt(0)) % 99991;
      return String(total);
    };
    const describe = (key: string, value: string | null): string | null => {
      if (key === 'auction.token') return `auction.token ${mark(value)}`;
      if (value === null) return `${key} removed`;
      try {
        const data = JSON.parse(value);
        if (data === null || typeof data !== 'object' || !('authnResult' in data)) return null;
        const left = Math.round((data.access_token_expires_at - Date.now()) / 1000);
        const access = mark(data.authnResult?.access_token);
        const refresh = mark(data.authnResult?.refresh_token);
        return `oidc access ${access} refresh ${refresh} expires in ${left} s`;
      } catch {
        return null;
      }
    };
    let last = '';
    const report = (key: string, value: string | null): void => {
      const line = describe(key, value);
      if (line === null || line === last) return;
      last = line;
      console.warn(`storage ${line}`);
    };
    const setItem = Storage.prototype.setItem;
    const removeItem = Storage.prototype.removeItem;
    Storage.prototype.setItem = function (this: Storage, key: string, value: string): void {
      if (this === window.localStorage) report(key, value);
      setItem.call(this, key, value);
    };
    Storage.prototype.removeItem = function (this: Storage, key: string): void {
      if (this === window.localStorage) report(key, null);
      removeItem.call(this, key);
    };
    window.addEventListener('storage', (event) => {
      if (event.key !== null) console.warn(`storage from another tab, ${event.key}`);
    });
  });
}

export function printTrailOnFailure(trail: string[], testInfo: TestInfo): void {
  if (testInfo.status === testInfo.expectedStatus) return;
  console.log(`trail of "${testInfo.title}"\n${trail.join('\n')}`);
}

function grantOf(body: string | null): string | null {
  return /grant_type=([a-z_]+)/.exec(body ?? '')?.[1] ?? null;
}

function pathOf(address: string): string {
  const url = new URL(address);
  return `${url.origin}${url.pathname}`;
}
