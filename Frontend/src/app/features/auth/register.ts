import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  FormField,
  email,
  form,
  maxDateError,
  maxLength,
  maxLengthError,
  patternError,
  required,
  submit,
  validate,
} from '@angular/forms/signals';
import { firstValueFrom } from 'rxjs';
import { toApiError } from '../../core/api/api-error';
import { OidcSession } from '../../core/auth/oidc-session';
import { RegisterData, Session } from '../../core/auth/session';
import { DoorPage } from '../../pixel/auth/door-page';
import { RevealPassword } from './reveal-password';

// mirrored from the backend RegisterCommandValidator
const PASSWORD_REQUIREMENTS = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^\da-zA-Z]).{8,}$/;
// BCrypt ignores everything after the first 72 UTF-8 bytes
const PASSWORD_MAX_BYTES = 72;

export function isPasswordStrong(password: string): boolean {
  return PASSWORD_REQUIREMENTS.test(password);
}

export function isPasswordWithinByteLimit(password: string): boolean {
  return new TextEncoder().encode(password).length <= PASSWORD_MAX_BYTES;
}

export function isBirthdayBeforeToday(birthday: string): boolean {
  return birthday < new Date().toISOString().slice(0, 10);
}

@Component({
  selector: 'app-register',
  imports: [FormField, RouterLink, DoorPage, RevealPassword],
  templateUrl: './register.html',
})
export class Register {
  private readonly session = inject(Session);
  private readonly oidc = inject(OidcSession);

  protected readonly error = signal<string | null>(null);
  protected readonly pending = signal(false);

  private readonly model = signal<RegisterData>({
    email: '',
    password: '',
    username: '',
    name: '',
    surname: '',
    birthday: '',
  });

  protected readonly registerForm = form(this.model, (path) => {
    required(path.email);
    email(path.email);
    required(path.username);
    maxLength(path.username, 30);
    required(path.name);
    maxLength(path.name, 30);
    required(path.surname);
    maxLength(path.surname, 30);
    required(path.password);
    validate(path.password, ({ value }) =>
      value() === '' || isPasswordStrong(value()) ? undefined : patternError(PASSWORD_REQUIREMENTS),
    );
    maxLength(path.password, 64);
    validate(path.password, ({ value }) =>
      isPasswordWithinByteLimit(value()) ? undefined : maxLengthError(PASSWORD_MAX_BYTES),
    );
    required(path.birthday);
    validate(path.birthday, ({ value }) =>
      value() === '' || isBirthdayBeforeToday(value()) ? undefined : maxDateError(new Date()),
    );
  });

  protected async submitForm(): Promise<void> {
    await submit(this.registerForm, async () => {
      this.error.set(null);
      this.pending.set(true);
      try {
        await firstValueFrom(this.session.register(this.model()));
        await this.enterKeycloak();
      } catch (err) {
        const apiError = toApiError(err);
        this.error.set(apiError.status === 409 ? 'This email is already taken.' : apiError.message);
      } finally {
        this.pending.set(false);
      }
    });
  }

  private async enterKeycloak(): Promise<void> {
    try {
      await firstValueFrom(this.oidc.login('/hub', this.model().email));
    } catch {
      this.error.set(
        'Your account is ready, but login is unavailable right now. Use Log in in a moment.',
      );
    }
  }
}
