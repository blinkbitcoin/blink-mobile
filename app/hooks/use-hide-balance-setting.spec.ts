import { useHideBalanceSetting } from '@app/hooks/use-hide-balance-setting';
import type { PersistentState } from '@app/store/persistent-state/state-migrations';
import { act, renderHook } from '@testing-library/react-native';

type Updater = (prev: PersistentState | undefined) => PersistentState | undefined;

const mockUpdateState = jest.fn<void, [Updater]>();
let mockPersistentState: Partial<PersistentState> = {};

jest.mock('@app/store/persistent-state', () => ({
  usePersistentStateContext: () => ({
    persistentState: mockPersistentState,
    updateState: mockUpdateState,
  }),
}));

describe('useHideBalanceSetting', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPersistentState = {};
  });

  it('reads the setting as off when it was never stored', async () => {
    const { result } = await renderHook(() => useHideBalanceSetting());

    expect(result.current.alwaysHideBalance).toBe(false);
  });

  it('reads the stored setting', async () => {
    mockPersistentState = { alwaysHideBalance: true };

    const { result } = await renderHook(() => useHideBalanceSetting());

    expect(result.current.alwaysHideBalance).toBe(true);
  });

  it('writes the setting onto the previous state and keeps the rest', async () => {
    const { result } = await renderHook(() => useHideBalanceSetting());

    await act(() => {
      result.current.setAlwaysHideBalance(true);
    });

    expect(mockUpdateState).toHaveBeenCalledTimes(1);
    const updater = mockUpdateState.mock.calls[0][0];
    const prev = { balanceHidden: true, alwaysHideBalance: false } as PersistentState;
    expect(updater(prev)).toEqual({ balanceHidden: true, alwaysHideBalance: true });
    // The previous object is not mutated.
    expect(prev.alwaysHideBalance).toBe(false);
  });

  it('leaves a missing state missing', async () => {
    const { result } = await renderHook(() => useHideBalanceSetting());

    await act(() => {
      result.current.setAlwaysHideBalance(false);
    });

    const updater = mockUpdateState.mock.calls[0][0];
    expect(updater(undefined)).toBeUndefined();
  });

  it('keeps the setter stable across renders', async () => {
    const { result, rerender } = await renderHook(() => useHideBalanceSetting());
    const first = result.current.setAlwaysHideBalance;

    rerender({});

    expect(result.current.setAlwaysHideBalance).toBe(first);
  });
});
