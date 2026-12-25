import { installStorageStub } from '../../../testing/storage-stub';
import { OidcStorage } from './oidc-storage';

const KEY = '0-game-spa';
const TOKENS = { access_token: 'a1', refresh_token: 'r1', id_token: 'i1' };

function stored(field: string): string | null {
  return window.localStorage.getItem(`${KEY}.${field}`);
}

describe('OidcStorage', () => {
  beforeEach(() => {
    installStorageStub();
  });

  it('returns null when nothing is stored', () => {
    expect(new OidcStorage().read(KEY)).toBeNull();
  });

  it('returns the entry the library wrote', () => {
    const storage = new OidcStorage();
    const entry = { authnResult: TOKENS, access_token_expires_at: 1700, session_state: null };

    storage.write(KEY, JSON.stringify(entry));

    expect(JSON.parse(storage.read(KEY) ?? '')).toEqual(entry);
  });

  it('stores each field under its own key', () => {
    new OidcStorage().write(
      KEY,
      JSON.stringify({ authnResult: TOKENS, access_token_expires_at: 1700 }),
    );

    expect(JSON.parse(stored('authnResult') ?? '')).toEqual(TOKENS);
    expect(stored('access_token_expires_at')).toBe('1700');
    expect(window.localStorage.getItem(KEY)).toBeNull();
  });

  it('writes only the field that changed', () => {
    const storage = new OidcStorage();
    storage.write(KEY, JSON.stringify({ authnResult: TOKENS, storageSilentRenewRunning: '' }));
    const written: string[] = [];
    const setItem = window.localStorage.setItem.bind(window.localStorage);
    window.localStorage.setItem = (field: string, text: string): void => {
      written.push(field);
      setItem(field, text);
    };

    storage.write(
      KEY,
      JSON.stringify({ authnResult: TOKENS, storageSilentRenewRunning: 'running' }),
    );

    expect(written).toEqual([`${KEY}.storageSilentRenewRunning`]);
  });

  it('removes a field the library dropped', () => {
    const storage = new OidcStorage();
    storage.write(KEY, JSON.stringify({ authnResult: TOKENS, codeVerifier: 'v1' }));

    storage.write(KEY, JSON.stringify({ authnResult: TOKENS }));

    expect(stored('codeVerifier')).toBeNull();
    expect(JSON.parse(storage.read(KEY) ?? '')).toEqual({ authnResult: TOKENS });
  });

  it('forgets every field when the library writes an empty entry', () => {
    const storage = new OidcStorage();
    storage.write(KEY, JSON.stringify({ authnResult: TOKENS }));

    storage.write(KEY, 'null');

    expect(storage.read(KEY)).toBeNull();
  });

  it('removes its own fields and leaves other keys alone', () => {
    const storage = new OidcStorage();
    storage.write(KEY, JSON.stringify({ authnResult: TOKENS, codeVerifier: 'v1' }));
    window.localStorage.setItem('auction.token', 'a1');
    window.localStorage.setItem(`${KEY}-other.authnResult`, '"x"');

    storage.remove(KEY);

    expect(storage.read(KEY)).toBeNull();
    expect(window.localStorage.getItem('auction.token')).toBe('a1');
    expect(window.localStorage.getItem(`${KEY}-other.authnResult`)).toBe('"x"');
  });
});
