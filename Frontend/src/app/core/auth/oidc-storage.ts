import { Injectable } from '@angular/core';
import { AbstractSecurityStorage } from 'angular-auth-oidc-client';

@Injectable({ providedIn: 'root' })
export class OidcStorage implements AbstractSecurityStorage {
  read(key: string): string | null {
    const fields = this.fieldsOf(key);
    if (fields.length === 0) return null;
    const entry: Record<string, unknown> = {};
    for (const field of fields) {
      const name = field.slice(key.length + 1);
      entry[name] = JSON.parse(window.localStorage.getItem(field) ?? 'null');
    }
    return JSON.stringify(entry);
  }

  write(key: string, value: string): void {
    const entry: Record<string, unknown> = JSON.parse(value) ?? {};
    const kept = new Set<string>();
    for (const [name, content] of Object.entries(entry)) {
      const field = `${key}.${name}`;
      const text = JSON.stringify(content);
      kept.add(field);
      if (window.localStorage.getItem(field) !== text) window.localStorage.setItem(field, text);
    }
    for (const field of this.fieldsOf(key)) {
      if (!kept.has(field)) window.localStorage.removeItem(field);
    }
  }

  remove(key: string): void {
    for (const field of this.fieldsOf(key)) window.localStorage.removeItem(field);
  }

  clear(): void {
    window.localStorage.clear();
  }

  private fieldsOf(key: string): string[] {
    const fields: string[] = [];
    for (let index = 0; index < window.localStorage.length; index++) {
      const field = window.localStorage.key(index);
      if (field?.startsWith(`${key}.`)) fields.push(field);
    }
    return fields;
  }
}
