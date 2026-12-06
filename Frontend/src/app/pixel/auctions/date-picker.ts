import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import {
  MINUTE_MS,
  QUICK_ENDS,
  addDays,
  addMonths,
  clampToWindow,
  floorToMinute,
  isDayAllowed,
  monthGrid,
  parseLocalInput,
  sameDay,
  startOfDay,
  startOfMonth,
  toLocalInput,
  withTime,
} from './calendar-rules';

const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const MINUTE_STEP = 5;
const DAY_LABEL = new Intl.DateTimeFormat('en-GB', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});
const MONTH_LABEL = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' });

function dayMove(key: string): number | null {
  switch (key) {
    case 'ArrowLeft':
      return -1;
    case 'ArrowRight':
      return 1;
    case 'ArrowUp':
      return -7;
    case 'ArrowDown':
      return 7;
    default:
      return null;
  }
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

@Component({
  selector: 'app-date-picker',
  host: {
    '(keydown.escape)': 'close(true)',
    '(focusout)': 'focusOut($event)',
    '(document:pointerdown)': 'outside($event)',
  },
  templateUrl: './date-picker.html',
  styleUrl: './date-picker.scss',
})
export class DatePicker {
  readonly value = input('');
  readonly now = input(new Date());
  readonly change = output<string>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected readonly open = signal(false);
  protected readonly view = signal(startOfMonth(new Date()));
  protected readonly focused = signal(startOfDay(new Date()));
  protected readonly weekdays = WEEKDAYS;
  protected readonly quickEnds = QUICK_ENDS;

  private readonly selected = computed(() => parseLocalInput(this.value()));
  private readonly timeSource = computed(
    () => this.selected() ?? floorToMinute(this.now().getTime() + 60 * MINUTE_MS),
  );

  protected readonly title = computed(() => MONTH_LABEL.format(this.view()));
  protected readonly hourText = computed(() => pad(this.timeSource().getHours()));
  protected readonly minuteText = computed(() => pad(this.timeSource().getMinutes()));
  protected readonly cells = computed(() => {
    const month = this.view().getMonth();
    const selected = this.selected();
    const now = this.now();
    return monthGrid(this.view()).map((day) => ({
      day,
      time: day.getTime(),
      label: day.getDate(),
      aria: DAY_LABEL.format(day),
      allowed: isDayAllowed(day, now),
      outside: day.getMonth() !== month,
      selected: selected !== null && sameDay(day, selected),
      today: sameDay(day, now),
      focus: sameDay(day, this.focused()),
    }));
  });

  protected toggle(): void {
    if (this.open()) {
      this.close(true);
      return;
    }
    const base = this.selected() ?? this.now();
    this.view.set(startOfMonth(base));
    this.focused.set(startOfDay(base));
    this.open.set(true);
    this.focusDay();
  }

  protected close(returnFocus: boolean): void {
    if (!this.open()) return;
    this.open.set(false);
    if (returnFocus) this.host.nativeElement.querySelector<HTMLElement>('.open')?.focus();
  }

  protected outside(event: Event): void {
    if (this.open() && !this.host.nativeElement.contains(event.target as Node)) {
      this.close(false);
    }
  }

  protected focusOut(event: FocusEvent): void {
    if (!this.open()) return;
    const next = event.relatedTarget as Node | null;
    if (next !== null) {
      if (!this.host.nativeElement.contains(next)) this.close(false);
      return;
    }
    setTimeout(() => {
      if (!this.host.nativeElement.contains(document.activeElement)) this.close(false);
    });
  }

  protected page(months: number): void {
    const next = addMonths(this.view(), months);
    this.view.set(next);
    this.focused.set(next);
  }

  protected dayKey(event: KeyboardEvent): void {
    if (event.key === 'Enter') {
      event.preventDefault();
      this.pickDay(this.focused());
      return;
    }
    const step = dayMove(event.key);
    if (step === null) return;
    event.preventDefault();
    const next = addDays(this.focused(), step);
    this.focused.set(next);
    if (next.getMonth() !== this.view().getMonth()) this.view.set(startOfMonth(next));
    this.focusDay();
  }

  protected pickDay(day: Date): void {
    if (!isDayAllowed(day, this.now())) return;
    this.focused.set(day);
    const time = this.timeSource();
    this.emit(withTime(day, time.getHours(), time.getMinutes()));
  }

  protected quick(offsetMs: number): void {
    const end = floorToMinute(this.now().getTime() + offsetMs);
    this.view.set(startOfMonth(end));
    this.focused.set(startOfDay(end));
    this.change.emit(toLocalInput(end));
  }

  protected stepHour(delta: number): void {
    this.emit(new Date(this.stepBase().getTime() + delta * 60 * MINUTE_MS));
  }

  protected stepMinute(delta: number): void {
    this.emit(new Date(this.stepBase().getTime() + delta * MINUTE_STEP * MINUTE_MS));
  }

  private stepBase(): Date {
    const time = this.timeSource();
    return withTime(this.targetDay(), time.getHours(), time.getMinutes());
  }

  private targetDay(): Date {
    return startOfDay(this.selected() ?? this.focused());
  }

  private emit(moment: Date): void {
    this.change.emit(toLocalInput(clampToWindow(moment, this.now())));
  }

  private focusDay(): void {
    afterNextRender(
      () => {
        const root = this.host.nativeElement;
        root.querySelector<HTMLElement>('.day[tabindex="0"]')?.focus({ preventScroll: true });
        root.querySelector('.pop')?.scrollIntoView?.({ block: 'nearest' });
      },
      { injector: this.injector },
    );
  }
}
