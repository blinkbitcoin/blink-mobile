import { useEffectiveTheme } from '@app/hooks/use-effective-theme';
import type { PersistentState } from '@app/store/persistent-state/state-migrations';
import { DefaultAccountId } from '@app/types/wallet';
import { act, renderHook } from '@testing-library/react-native';

let mockPersistentState: Partial<PersistentState>;
const mockUpdateState = jest.fn();

jest.mock('@app/store/persistent-state', () => ({
  usePersistentStateContext: () => ({
    persistentState: mockPersistentState,
    updateState: mockUpdateState,
  }),
}));

type Updater = (state: PersistentState | undefined) => PersistentState | undefined;

const lastUpdater = (): Updater =>
  mockUpdateState.mock.calls[mockUpdateState.mock.calls.length - 1][0];

describe('useEffectiveTheme', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPersistentState = {};
  });

  it('defaults to the system theme when nothing is stored', async () => {
    const { result } = await renderHook(() => useEffectiveTheme());

    expect(result.current.theme).toBe('system');
  });

  it('reads the custodial slot when no account is active', async () => {
    mockPersistentState = { themeByAccountId: { [DefaultAccountId.Custodial]: 'dark' } };

    const { result } = await renderHook(() => useEffectiveTheme());

    expect(result.current.theme).toBe('dark');
  });

  it("reads the active account's slot", async () => {
    mockPersistentState = {
      activeAccountId: 'sc-1',
      themeByAccountId: { [DefaultAccountId.Custodial]: 'dark', 'sc-1': 'light' },
    };

    const { result } = await renderHook(() => useEffectiveTheme());

    expect(result.current.theme).toBe('light');
  });

  it('setTheme stores the theme under the active account in the previous state', async () => {
    const { result } = await renderHook(() => useEffectiveTheme());

    await act(() => result.current.setTheme('dark'));

    expect(mockUpdateState).toHaveBeenCalledTimes(1);
    const prev = {
      activeAccountId: 'sc-2',
      themeByAccountId: { [DefaultAccountId.Custodial]: 'light' },
    } as unknown as PersistentState;
    expect(lastUpdater()(prev)).toEqual({
      activeAccountId: 'sc-2',
      themeByAccountId: { [DefaultAccountId.Custodial]: 'light', 'sc-2': 'dark' },
    });
  });

  it('setTheme leaves a missing state as undefined', async () => {
    const { result } = await renderHook(() => useEffectiveTheme());

    await act(() => result.current.setTheme('light'));

    expect(lastUpdater()(undefined)).toBeUndefined();
  });

  it('keeps the same setTheme between renders', async () => {
    const { result, rerender } = await renderHook(() => useEffectiveTheme());
    const first = result.current.setTheme;

    rerender({});

    expect(result.current.setTheme).toBe(first);
  });
});
