import { Component, DestroyRef, effect, inject, input, signal, untracked } from '@angular/core';
import { TAG_MS } from './price-bump';

export function extensionText(before: string, after: string): string | null {
  const grown = Date.parse(after) - Date.parse(before);
  return grown > 0 ? `+${Math.round(grown / 1000)} s` : null;
}

interface Tag {
  readonly id: number;
  readonly text: string;
}

@Component({
  selector: 'app-extension-tag',
  host: { 'aria-hidden': 'true' },
  template: `
    @for (tag of tags(); track tag.id) {
      <span class="tag" [attr.data-text]="tag.text"></span>
    }
  `,
})
export class ExtensionTag {
  readonly endsOn = input.required<string>();

  protected readonly tags = signal<readonly Tag[]>([]);

  private previous: string | null = null;
  private extensions = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    effect(() => {
      const endsOn = this.endsOn();
      const from = this.previous;
      this.previous = endsOn;
      if (from === null) return;
      untracked(() => this.extend(from, endsOn));
    });
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }

  private extend(from: string, to: string): void {
    const text = extensionText(from, to);
    if (text === null) return;
    clearTimeout(this.timer);
    this.tags.set([{ id: ++this.extensions, text }]);
    this.timer = setTimeout(() => this.tags.set([]), TAG_MS);
  }
}
