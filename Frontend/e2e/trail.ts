import { Page, TestInfo } from '@playwright/test';

export function followTrail(page: Page): string[] {
  const trail: string[] = [];
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) trail.push(`page ${pathOf(frame.url())}`);
  });
  page.on('response', (response) => {
    if (response.status() >= 400) {
      trail.push(`${response.status()} ${response.request().method()} ${pathOf(response.url())}`);
    }
  });
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') {
      trail.push(`console ${message.type()} ${message.text()}`);
    }
  });
  page.on('pageerror', (error) => trail.push(`error ${error.message}`));
  return trail;
}

export function printTrailOnFailure(trail: string[], testInfo: TestInfo): void {
  if (testInfo.status === testInfo.expectedStatus) return;
  console.log(`trail of "${testInfo.title}"\n${trail.join('\n')}`);
}

function pathOf(address: string): string {
  const url = new URL(address);
  return `${url.origin}${url.pathname}`;
}
