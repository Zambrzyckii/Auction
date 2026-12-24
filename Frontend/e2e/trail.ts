import { Page, TestInfo } from '@playwright/test';

export function followTrail(page: Page, trail: string[], tab: string): void {
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) trail.push(`${tab} page ${pathOf(frame.url())}`);
  });
  page.on('response', (response) => {
    if (response.status() >= 400) {
      const request = `${response.request().method()} ${pathOf(response.url())}`;
      trail.push(`${tab} ${response.status()} ${request}`);
    }
  });
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') {
      trail.push(`${tab} console ${message.type()} ${message.text()}`);
    }
  });
  page.on('pageerror', (error) => trail.push(`${tab} error ${error.message}`));
}

export function printTrailOnFailure(trail: string[], testInfo: TestInfo): void {
  if (testInfo.status === testInfo.expectedStatus) return;
  console.log(`trail of "${testInfo.title}"\n${trail.join('\n')}`);
}

function pathOf(address: string): string {
  const url = new URL(address);
  return `${url.origin}${url.pathname}`;
}
