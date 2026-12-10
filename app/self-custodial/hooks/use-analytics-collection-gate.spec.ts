import { AnalyticsDomain } from '@app/self-custodial/analytics-identity';
import { useAnalyticsCollectionGate } from '@app/self-custodial/hooks/use-analytics-collection-gate';
import type { PersistentState } from '@app/store/persistent-state/state-migrations';
import { AccountMode } from '@app/types/account';
import { it } from '@jest/globals';
import { renderHook } from '@testing-library/react-native';

const mockSetAnalyticsDomain = jest.fn();

jest.mock('@app/self-custodial/analytics-identity', () => ({
  ...jest.requireActual('@app/self-custodial/analytics-identity'),
  setAnalyticsDomain: (...args: unknown[]) => mockSetAnalyticsDomain(...args),
}));

const custodialState: PersistentState = {
  schemaVersion: 21,
  blinkInstance: { id: 'Main' },
  blinkAuthToken: '',
  activeAccountId: 'custodial-default',
};

let mockPersistentState: PersistentState | undefined = custodialState;

jest.mock('@app/store/persistent-state', () => ({
  usePersistentStateContext: () => ({
    persistentState: mockPersistentState,
    updateState: jest.fn(),
  }),
}));

const withSelfCustodialActive = (mode: AccountMode | null) => {
  mockPersistentState = {
    ...custodialState,
    activeAccountId: 'sc-1',
    selfCustodialAccountModeByAccountId: mode ? { 'sc-1': mode } : {},
  };
};

describe('useAnalyticsCollectionGate', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPersistentState = custodialState;
  });

  it.each([
    ['custodial is active', () => undefined, AnalyticsDomain.Custodial],
    [
      'an Incognito account is active',
      () => withSelfCustodialActive(AccountMode.Anon),
      AnalyticsDomain.Anon,
    ],
    [
      'an Enhanced account is active',
      () => withSelfCustodialActive(AccountMode.Enhanced),
      AnalyticsDomain.Enhanced,
    ],
    [
      'a self-custodial account has no mode yet',
      () => withSelfCustodialActive(null),
      AnalyticsDomain.Unset,
    ],
  ])('reports %s', async (_label, arrange, expected) => {
    arrange();

    await renderHook(() => useAnalyticsCollectionGate());

    expect(mockSetAnalyticsDomain).toHaveBeenCalledTimes(1);
    expect(mockSetAnalyticsDomain).toHaveBeenCalledWith(expected);
  });

  /** Before the persisted state loads no self-custodial account is known to be active,
   *  which reads as custodial. */
  it('reports custodial while the persisted state has not loaded', async () => {
    mockPersistentState = undefined;

    await renderHook(() => useAnalyticsCollectionGate());

    expect(mockSetAnalyticsDomain).toHaveBeenCalledWith(AnalyticsDomain.Custodial);
  });

  it('reports again when the active account switches, and not on a plain re-render', async () => {
    const { rerender } = await renderHook(() => useAnalyticsCollectionGate());
    await rerender({});
    expect(mockSetAnalyticsDomain).toHaveBeenCalledTimes(1);

    withSelfCustodialActive(AccountMode.Enhanced);
    await rerender({});

    expect(mockSetAnalyticsDomain).toHaveBeenLastCalledWith(AnalyticsDomain.Enhanced);
    expect(mockSetAnalyticsDomain).toHaveBeenCalledTimes(2);
  });
});
