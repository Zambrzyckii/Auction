import { Injectable } from '@angular/core';

export const TOKEN_KEY = 'auction.token';
export const LEGACY_REFRESH_KEY = 'auction.refresh';

@Injectable({ providedIn: 'root' })
export class TokenStorage {
  get(): string | null {
    return window.localStorage.getItem(TOKEN_KEY);
  }

  set(token: string): void {
    window.localStorage.setItem(TOKEN_KEY, token);
  }

  clear(): void {
    window.localStorage.removeItem(TOKEN_KEY);
    window.localStorage.removeItem(LEGACY_REFRESH_KEY);
  }
}
