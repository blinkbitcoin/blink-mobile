import { usePreferredAmountCurrency } from '@app/hooks/use-preferred-amount-currency';
import { PreferredAmountCurrency } from '@app/store/persistent-state/preferred-amount-currency';
import type { PersistentState } from '@app/store/persistent-state/state-migrations';
import { DefaultAccountId } from '@app/types/wallet';
import { act, renderHook } from '@testing-library/react-native';

const mockUpdateState = jest.fn();
let mockPersistentState: PersistentState;
let mockLegacyCurrency: string | null | undefined;

jest.mock('@app/store/persistent-state', () => ({
  usePersistentStateContext: () => ({
    persistentState: mockPersistentState,
    updateState: mockUpdateState,
  }),
}));

jest.mock('@app/graphql/generated', () => ({
  usePreferredAmountCurrencyQuery: () => ({
    data: { preferredAmountCurrency: mockLegacyCurrency },
  }),
}));

const SELF_CUSTODIAL_ID = 'self-custodial-account';

const baseState: PersistentState = {
  schemaVersion: 24,
  blinkInstance: { id: 'Main' },
  blinkAuthToken: '',
};

/** Runs the updater the hook handed to `updateState` against a state. */
const applyLastUpdate = (state: PersistentState | undefined) =>
  mockUpdateState.mock.calls[mockUpdateState.mock.calls.length - 1][0](state);

describe('usePreferredAmountCurrency', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPersistentState = { ...baseState };
    mockLegacyCurrency = null;
  });

  it('is unset when nothing was ever chosen', async () => {
    const { result } = await renderHook(() => usePreferredAmountCurrency());

    expect(result.current.preferredAmountCurrency).toBeUndefined();
  });

  it("reads the active account's choice from persistent state", async () => {
    mockPersistentState = {
      ...baseState,
      activeAccountId: SELF_CUSTODIAL_ID,
      preferredAmountCurrencyByAccountId: {
        [SELF_CUSTODIAL_ID]: PreferredAmountCurrency.Default,
        [DefaultAccountId.Custodial]: PreferredAmountCurrency.Display,
      },
    };

    const { result } = await renderHook(() => usePreferredAmountCurrency());

    expect(result.current.preferredAmountCurrency).toBe(PreferredAmountCurrency.Default);
  });

  it("falls back to an older build's choice on the Apollo cache until one is saved", async () => {
    mockLegacyCurrency = PreferredAmountCurrency.Default;

    const { result } = await renderHook(() => usePreferredAmountCurrency());

    expect(result.current.preferredAmountCurrency).toBe(PreferredAmountCurrency.Default);
  });

  it('prefers the persisted choice over the legacy one', async () => {
    mockLegacyCurrency = PreferredAmountCurrency.Default;
    mockPersistentState = {
      ...baseState,
      preferredAmountCurrencyByAccountId: {
        [DefaultAccountId.Custodial]: PreferredAmountCurrency.Display,
      },
    };

    const { result } = await renderHook(() => usePreferredAmountCurrency());

    expect(result.current.preferredAmountCurrency).toBe(PreferredAmountCurrency.Display);
  });

  it('ignores a legacy value that is not a known currency', async () => {
    mockLegacyCurrency = 'sats';

    const { result } = await renderHook(() => usePreferredAmountCurrency());

    expect(result.current.preferredAmountCurrency).toBeUndefined();
  });

  it('saves the choice under the active account', async () => {
    mockPersistentState = { ...baseState, activeAccountId: SELF_CUSTODIAL_ID };
    const { result } = await renderHook(() => usePreferredAmountCurrency());

    await act(() => result.current.savePreferredAmountCurrency(PreferredAmountCurrency.Default));

    expect(applyLastUpdate(mockPersistentState).preferredAmountCurrencyByAccountId).toEqual({
      [SELF_CUSTODIAL_ID]: PreferredAmountCurrency.Default,
    });
  });
});
