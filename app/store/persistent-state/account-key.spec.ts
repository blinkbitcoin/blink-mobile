import { resolveAccountKey } from '@app/store/persistent-state/account-key';
import { defaultPersistentState } from '@app/store/persistent-state/state-migrations';
import { DefaultAccountId } from '@app/types/wallet';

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
