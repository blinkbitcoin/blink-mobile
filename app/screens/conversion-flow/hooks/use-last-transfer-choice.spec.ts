import { WalletCurrency } from '@app/graphql/generated';
import { useLastTransferChoice } from '@app/screens/conversion-flow/hooks/use-last-transfer-choice';
import type { PersistentState } from '@app/store/persistent-state/state-migrations';
import { act, renderHook } from '@testing-library/react-native';

const baseState = {
  schemaVersion: 24,
  blinkInstance: { id: 'Main' },
  blinkAuthToken: '',
} as PersistentState;

let mockPersistentState: PersistentState = baseState;
const mockUpdateState = jest.fn();
jest.mock('@app/store/persistent-state', () => ({
  usePersistentStateContext: () => ({
    persistentState: mockPersistentState,
    updateState: mockUpdateState,
  }),
}));

const withChoice = (choice: Record<string, unknown>): PersistentState => ({
  ...baseState,
  lastTransferChoiceByAccountId: { 'custodial-default': choice },
});

/** Runs every update the hook sent against `state`. */
const applyUpdates = (state: PersistentState) =>
  mockUpdateState.mock.calls.reduce(
    (prev: PersistentState | undefined, [update]) => update(prev),
    state,
  );

describe('useLastTransferChoice', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPersistentState = baseState;
  });

  it('opens on no choice when none was saved', async () => {
    const { result } = await renderHook(() => useLastTransferChoice());

    expect(result.current.openingChoice).toEqual({});
  });

  it('opens on the saved choice', async () => {
    mockPersistentState = withChoice({
      fromCurrency: WalletCurrency.Usd,
      inputCurrency: 'display',
    });

    const { result } = await renderHook(() => useLastTransferChoice());

    expect(result.current.openingChoice).toEqual({
      fromCurrency: WalletCurrency.Usd,
      inputCurrency: 'display',
    });
  });

  /** What the user picks on this visit is for the next one, not applied again now. */
  it('keeps the opening choice when the saved one changes later', async () => {
    mockPersistentState = withChoice({ fromCurrency: WalletCurrency.Usd });
    const { result, rerender } = await renderHook(() => useLastTransferChoice());

    mockPersistentState = withChoice({ fromCurrency: WalletCurrency.Btc });
    await rerender({});

    expect(result.current.openingChoice).toEqual({ fromCurrency: WalletCurrency.Usd });
  });

  it('saves a choice merged into the one already kept', async () => {
    const { result } = await renderHook(() => useLastTransferChoice());

    await act(() => {
      result.current.saveChoice({ inputCurrency: WalletCurrency.Btc });
    });

    const saved = applyUpdates(withChoice({ fromCurrency: WalletCurrency.Usd }));
    expect(saved?.lastTransferChoiceByAccountId?.['custodial-default']).toEqual({
      fromCurrency: WalletCurrency.Usd,
      inputCurrency: WalletCurrency.Btc,
    });
  });

  it('writes nothing while the state is not loaded', async () => {
    const { result } = await renderHook(() => useLastTransferChoice());

    await act(() => {
      result.current.saveChoice({ fromCurrency: WalletCurrency.Btc });
    });

    expect(applyUpdates(undefined as unknown as PersistentState)).toBeUndefined();
  });
});
