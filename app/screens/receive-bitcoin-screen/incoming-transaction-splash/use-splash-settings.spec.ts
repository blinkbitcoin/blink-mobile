import type { TranslationFunctions } from '@app/i18n/i18n-types';
import {
  toastSplashSetting,
  useSplashSettings,
} from '@app/screens/receive-bitcoin-screen/incoming-transaction-splash/use-splash-settings';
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

jest.mock('@app/config/feature-flags-context', () => ({
  useRemoteConfig: () => ({ incomingTransactionSplashMinSats: 100 }),
}));

const mockToastShow = jest.fn();
jest.mock('@app/utils/toast', () => ({
  toastShow: (...args: unknown[]) => mockToastShow(...args),
}));

describe('useSplashSettings', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPersistentState = {};
  });

  it('is on, at the remote-config minimum, until the user sets their own', async () => {
    const { result } = await renderHook(() => useSplashSettings());

    expect(result.current.enabled).toBe(true);
    expect(result.current.minSats).toBe(100);
  });

  it('reads what the user stored', async () => {
    mockPersistentState = {
      incomingTransactionSplashEnabled: false,
      incomingTransactionSplashMinSats: 0,
    };

    const { result } = await renderHook(() => useSplashSettings());

    expect(result.current.enabled).toBe(false);
    expect(result.current.minSats).toBe(0);
  });

  it('stores each setting onto the previous state and keeps the rest', async () => {
    const { result } = await renderHook(() => useSplashSettings());
    const prev = { balanceHidden: true } as PersistentState;

    await act(() => {
      result.current.setEnabled(false);
      result.current.setMinSats(250);
    });

    const [enable, minimum] = mockUpdateState.mock.calls.map(([updater]) => updater);
    expect(enable(prev)).toEqual({ balanceHidden: true, incomingTransactionSplashEnabled: false });
    expect(minimum(prev)).toEqual({ balanceHidden: true, incomingTransactionSplashMinSats: 250 });
    expect(enable(undefined)).toBeUndefined();
  });
});

describe('toastSplashSetting', () => {
  const translations = {
    IncomingTransactionSplash: { toastOn: () => 'on', toastOff: () => 'off' },
  } as unknown as TranslationFunctions;

  it.each([
    [true, 'on'],
    [false, 'off'],
  ])('confirms the splash turned %s', (enabled, message) => {
    toastSplashSetting({ enabled, LL: translations });

    const [{ type, message: toMessage }] = mockToastShow.mock.lastCall as [
      { type: string; message: (LL: TranslationFunctions) => string },
    ];
    expect(type).toBe('success');
    expect(toMessage(translations)).toBe(message);
  });
});
