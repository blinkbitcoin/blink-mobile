import { resolveAccountKey, resolveSessionKey } from '@app/store/persistent-state/account-key';
import { defaultPersistentState } from '@app/store/persistent-state/state-migrations';
import { DefaultAccountId } from '@app/types/wallet';

const TOKEN = 'session-token-a';

describe('resolveAccountKey', () => {
  it('returns the active account id when one is set', () => {
    expect(resolveAccountKey({ ...defaultPersistentState, activeAccountId: 'sc-account-1' })).toBe(
      'sc-account-1',
    );
  });

  it('falls back to the custodial default slot when no account is active', () => {
    expect(resolveAccountKey({ ...defaultPersistentState, activeAccountId: undefined })).toBe(
      DefaultAccountId.Custodial,
    );
    expect(DefaultAccountId.Custodial).toBe('custodial-default');
  });

  it('keeps an empty-string active account id rather than falling back', () => {
    // Only null/undefined fall back; an empty id is used as the key as-is.
    expect(resolveAccountKey({ ...defaultPersistentState, activeAccountId: '' })).toBe('');
  });
});

describe('resolveSessionKey', () => {
  it('keeps no credential: the token is digested, not kept', () => {
    const key = resolveSessionKey({ blinkAuthToken: TOKEN, activeAccountId: undefined });

    expect(key).not.toContain(TOKEN);
    expect(key).toMatch(/^[0-9a-f]{64}:/);
  });

  /** The client treats a profile id never saved and the custodial default alike. */
  it('is the same session before and after the custodial profile id is first saved', () => {
    expect(resolveSessionKey({ blinkAuthToken: TOKEN, activeAccountId: undefined })).toBe(
      resolveSessionKey({
        blinkAuthToken: TOKEN,
        activeAccountId: DefaultAccountId.Custodial,
      }),
    );
  });

  /** A self-custodial profile keeps the custodial token stored while it is active. */
  it('tells profiles apart under the same stored token', () => {
    expect(
      resolveSessionKey({ blinkAuthToken: TOKEN, activeAccountId: 'self-custodial-1' }),
    ).not.toBe(resolveSessionKey({ blinkAuthToken: TOKEN, activeAccountId: undefined }));
  });

  it('tells sessions apart by their token', () => {
    expect(resolveSessionKey({ blinkAuthToken: TOKEN, activeAccountId: undefined })).not.toBe(
      resolveSessionKey({
        blinkAuthToken: 'session-token-b',
        activeAccountId: undefined,
      }),
    );
  });
});
