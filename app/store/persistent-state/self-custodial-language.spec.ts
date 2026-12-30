import {
  getSelfCustodialLanguage,
  withSelfCustodialLanguage,
  withSelfCustodialLanguageForAccount,
} from '@app/store/persistent-state/self-custodial-language';
import type { PersistentState } from '@app/store/persistent-state/state-migrations';
import { DefaultAccountId } from '@app/types/wallet';

const baseState: PersistentState = {
  schemaVersion: 24,
  blinkInstance: { id: 'Main' },
  blinkAuthToken: '',
};

describe('getSelfCustodialLanguage', () => {
  it('returns DEFAULT as the ultimate default', () => {
    expect(getSelfCustodialLanguage(baseState)).toBe('DEFAULT');
  });

  it('returns the per-account map value when set for the active id', () => {
    const state: PersistentState = {
      ...baseState,
      activeAccountId: 'self-custodial-1',
      selfCustodialLanguageByAccountId: {
        'self-custodial-1': 'es',
        'self-custodial-2': 'fr',
      },
    };

    expect(getSelfCustodialLanguage(state)).toBe('es');
  });

  it('isolates language per active account', () => {
    const map = { 'self-custodial-1': 'es', 'self-custodial-2': 'fr' };

    expect(
      getSelfCustodialLanguage({
        ...baseState,
        activeAccountId: 'self-custodial-1',
        selfCustodialLanguageByAccountId: map,
      }),
    ).toBe('es');

    expect(
      getSelfCustodialLanguage({
        ...baseState,
        activeAccountId: 'self-custodial-2',
        selfCustodialLanguageByAccountId: map,
      }),
    ).toBe('fr');
  });

  it('falls back to DEFAULT when map is absent for the active id', () => {
    const state: PersistentState = {
      ...baseState,
      activeAccountId: 'self-custodial-new',
      selfCustodialLanguageByAccountId: { 'self-custodial-other': 'es' },
    };

    expect(getSelfCustodialLanguage(state)).toBe('DEFAULT');
  });

  it('returns DEFAULT when active is custodial', () => {
    const state: PersistentState = {
      ...baseState,
      activeAccountId: DefaultAccountId.Custodial,
      selfCustodialLanguageByAccountId: { 'self-custodial-1': 'es' },
    };

    expect(getSelfCustodialLanguage(state)).toBe('DEFAULT');
  });

  it('returns DEFAULT when there is no active account', () => {
    const state: PersistentState = {
      ...baseState,
      selfCustodialLanguageByAccountId: { 'self-custodial-1': 'es' },
    };

    expect(getSelfCustodialLanguage(state)).toBe('DEFAULT');
  });
});

describe('withSelfCustodialLanguage', () => {
  it('writes the language under the active self-custodial id', () => {
    const state: PersistentState = { ...baseState, activeAccountId: 'self-custodial-1' };

    const next = withSelfCustodialLanguage(state, 'es');

    expect(next.selfCustodialLanguageByAccountId).toEqual({
      'self-custodial-1': 'es',
    });
  });

  it('preserves entries for other accounts when writing', () => {
    const state: PersistentState = {
      ...baseState,
      activeAccountId: 'self-custodial-2',
      selfCustodialLanguageByAccountId: { 'self-custodial-1': 'es' },
    };

    const next = withSelfCustodialLanguage(state, 'fr');

    expect(next.selfCustodialLanguageByAccountId).toEqual({
      'self-custodial-1': 'es',
      'self-custodial-2': 'fr',
    });
  });

  it('overwrites the existing value for the active id', () => {
    const state: PersistentState = {
      ...baseState,
      activeAccountId: 'self-custodial-1',
      selfCustodialLanguageByAccountId: { 'self-custodial-1': 'es' },
    };

    const next = withSelfCustodialLanguage(state, 'fr');

    expect(next.selfCustodialLanguageByAccountId).toEqual({
      'self-custodial-1': 'fr',
    });
  });

  it('returns the same state when active is custodial', () => {
    const state: PersistentState = {
      ...baseState,
      activeAccountId: DefaultAccountId.Custodial,
    };

    expect(withSelfCustodialLanguage(state, 'es')).toBe(state);
  });

  it('returns the same state when no active account is set', () => {
    expect(withSelfCustodialLanguage(baseState, 'es')).toBe(baseState);
  });
});

describe('withSelfCustodialLanguageForAccount', () => {
  it('writes for an explicit id while the active account is custodial', () => {
    const state: PersistentState = {
      ...baseState,
      activeAccountId: DefaultAccountId.Custodial,
    };

    const next = withSelfCustodialLanguageForAccount(state, 'self-custodial-new', 'es');

    expect(next.selfCustodialLanguageByAccountId).toEqual({
      'self-custodial-new': 'es',
    });
  });

  it('refuses the custodial sentinel as target id', () => {
    expect(withSelfCustodialLanguageForAccount(baseState, DefaultAccountId.Custodial, 'es')).toBe(
      baseState,
    );
  });
});
