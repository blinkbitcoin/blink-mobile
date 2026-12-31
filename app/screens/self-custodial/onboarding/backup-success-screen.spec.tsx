import { SUCCESS_SHORT_HOLD_MS, successScreenExitMs } from '@app/components/success-screen';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { BackupSuccessScreen } from '@app/screens/self-custodial/onboarding/backup-success-screen';
import { it } from '@jest/globals';
import { act, render } from '@testing-library/react-native';
import { flushEffects } from '../../../../__tests__/helpers/flush-effects';
import { ContextForScreen } from '../../../../__tests__/screens/helper';

const mockClearCheckpoint = jest.fn();
jest.mock('@app/screens/account-migration/hooks', () => ({
  ...jest.requireActual('@app/screens/account-migration/hooks'),
  useMigrationCheckpoint: () => ({
    clearCheckpoint: mockClearCheckpoint,
  }),
}));

const mockDispatch = jest.fn();
type BeforeRemoveEvent = {
  data: { action: { type: string } };
  preventDefault: () => void;
};
let mockBeforeRemove: ((event: BeforeRemoveEvent) => void) | null = null;
const mockAddListener = jest.fn((_name: string, listener: (event: BeforeRemoveEvent) => void) => {
  mockBeforeRemove = listener;
  return () => {
    mockBeforeRemove = null;
  };
});
const mockRouteParams = jest.fn<
  { reBackup?: boolean; message?: string; returnToTransactionId?: string } | undefined,
  []
>();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ dispatch: mockDispatch, addListener: mockAddListener }),
  useRoute: () => ({ params: mockRouteParams() }),
  CommonActions: {
    reset: (config: { index: number; routes: { name: string }[] }) => ({
      type: 'RESET',
      payload: config,
    }),
  },
}));

loadLocale('en');
const LL = i18nObject('en');

const SUCCESS_DELAY = successScreenExitMs(SUCCESS_SHORT_HOLD_MS);

/** Back to the existing details screen, its other params kept. */
const RETURN_TO_TRANSACTION = {
  type: 'POP_TO',
  payload: { name: 'transactionDetail', params: { txid: 'tx-1' }, merge: true },
};

describe('BackupSuccessScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRouteParams.mockReturnValue(undefined);
    mockBeforeRemove = null;
  });

  it('renders success message', async () => {
    const { getByText } = await render(
      <ContextForScreen>
        <BackupSuccessScreen />
      </ContextForScreen>,
    );

    expect(getByText(LL.BackupScreen.ManualBackup.Success.title())).toBeTruthy();
    await flushEffects();
  });

  it('renders generic success copy when reBackup param is true', async () => {
    mockRouteParams.mockReturnValue({ reBackup: true });

    const { getByText, queryByText } = await render(
      <ContextForScreen>
        <BackupSuccessScreen />
      </ContextForScreen>,
    );

    expect(getByText(LL.common.success())).toBeTruthy();
    expect(queryByText(LL.BackupScreen.ManualBackup.Success.title())).toBeNull();
    await flushEffects();
  });

  it('uses the caller-supplied message when provided, regardless of reBackup', async () => {
    mockRouteParams.mockReturnValue({
      reBackup: true,
      message: LL.BackupScreen.ManualBackup.Success.testSuccess(),
    });

    const { getByText, queryByText } = await render(
      <ContextForScreen>
        <BackupSuccessScreen />
      </ContextForScreen>,
    );

    expect(getByText(LL.BackupScreen.ManualBackup.Success.testSuccess())).toBeTruthy();
    expect(queryByText(LL.common.success())).toBeNull();
    await flushEffects();
  });

  it('falls back to onboarding copy when neither reBackup nor message are set', async () => {
    mockRouteParams.mockReturnValue({});

    const { getByText } = await render(
      <ContextForScreen>
        <BackupSuccessScreen />
      </ContextForScreen>,
    );

    expect(getByText(LL.BackupScreen.ManualBackup.Success.title())).toBeTruthy();
    await flushEffects();
  });

  it('renders without crashing', async () => {
    const { toJSON } = await render(
      <ContextForScreen>
        <BackupSuccessScreen />
      </ContextForScreen>,
    );

    expect(toJSON()).toBeTruthy();
    await flushEffects();
  });

  it('holds the screen 2 s after the badge settles and then navigates home', async () => {
    jest.useFakeTimers({ doNotFake: ['setImmediate'] });
    await render(
      <ContextForScreen>
        <BackupSuccessScreen />
      </ContextForScreen>,
    );
    await flushEffects();

    await act(() => {
      jest.advanceTimersByTime(SUCCESS_DELAY - 1);
    });
    expect(mockDispatch).not.toHaveBeenCalled();

    await act(() => {
      jest.advanceTimersByTime(1);
    });
    jest.useRealTimers();

    expect(mockDispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'RESET',
        payload: { index: 0, routes: [{ name: 'Primary' }] },
      }),
    );
  });

  describe('started from the note to self popup', () => {
    it('names what was backed up', async () => {
      mockRouteParams.mockReturnValue({
        reBackup: true,
        message: LL.TransactionDetailScreen.noteToSelfBackupSuccess(),
        returnToTransactionId: 'tx-1',
      });

      const { getByText, queryByText } = await render(
        <ContextForScreen>
          <BackupSuccessScreen />
        </ContextForScreen>,
      );

      expect(getByText('Your wallet and notes are backed up')).toBeTruthy();
      expect(queryByText(LL.common.success())).toBeNull();
      await flushEffects();
    });

    it('holds, then goes back to that transaction instead of home', async () => {
      mockRouteParams.mockReturnValue({ returnToTransactionId: 'tx-1' });
      jest.useFakeTimers({ doNotFake: ['setImmediate'] });
      await render(
        <ContextForScreen>
          <BackupSuccessScreen />
        </ContextForScreen>,
      );
      await flushEffects();

      await act(() => {
        jest.advanceTimersByTime(SUCCESS_DELAY);
      });
      jest.useRealTimers();

      expect(mockDispatch).toHaveBeenCalledTimes(1);
      expect(mockDispatch).toHaveBeenCalledWith(RETURN_TO_TRANSACTION);
    });
  });

  it('leaves any pending migration checkpoint untouched', async () => {
    jest.useFakeTimers({ doNotFake: ['setImmediate'] });
    await render(
      <ContextForScreen>
        <BackupSuccessScreen />
      </ContextForScreen>,
    );
    await flushEffects();

    await act(() => {
      jest.advanceTimersByTime(SUCCESS_DELAY);
    });
    jest.useRealTimers();

    expect(mockClearCheckpoint).not.toHaveBeenCalled();
  });
  /** Leaving clears the reset to Primary this screen holds, and every way here lands
   *  with the flow already over: a restore's terms behind it, the account already
   *  active. So the user's back goes home at once instead. */
  describe("on the user's back", () => {
    const HOME_RESET = expect.objectContaining({
      type: 'RESET',
      payload: { index: 0, routes: [{ name: 'Primary' }] },
    });

    const removeWith = async (type: string) => {
      const preventDefault = jest.fn();
      await act(() => {
        mockBeforeRemove?.({ data: { action: { type } }, preventDefault });
      });
      return preventDefault;
    };

    it.each(['GO_BACK', 'POP'])('goes home at once on %s', async (type) => {
      await render(
        <ContextForScreen>
          <BackupSuccessScreen />
        </ContextForScreen>,
      );
      await flushEffects();
      mockDispatch.mockClear();

      const preventDefault = await removeWith(type);

      expect(preventDefault).toHaveBeenCalledTimes(1);
      expect(mockDispatch).toHaveBeenCalledTimes(1);
      expect(mockDispatch).toHaveBeenCalledWith(HOME_RESET);
    });

    /** The reset it dispatches is a removal too, and so is a logout or a gate: those
     *  go through untouched, or going home would refuse itself. */
    it('lets a removal the app dispatched through', async () => {
      await render(
        <ContextForScreen>
          <BackupSuccessScreen />
        </ContextForScreen>,
      );
      await flushEffects();
      mockDispatch.mockClear();

      const preventDefault = await removeWith('RESET');

      expect(preventDefault).not.toHaveBeenCalled();
      expect(mockDispatch).not.toHaveBeenCalled();
    });

    it('goes back to the transaction instead when the note to self popup started the backup', async () => {
      mockRouteParams.mockReturnValue({ returnToTransactionId: 'tx-1' });
      await render(
        <ContextForScreen>
          <BackupSuccessScreen />
        </ContextForScreen>,
      );
      await flushEffects();
      mockDispatch.mockClear();

      const preventDefault = await removeWith('GO_BACK');

      expect(preventDefault).toHaveBeenCalledTimes(1);
      expect(mockDispatch).toHaveBeenCalledWith(RETURN_TO_TRANSACTION);
      expect(mockDispatch).not.toHaveBeenCalledWith(HOME_RESET);
    });

    /** The pop back to the transaction is not the user's back, so it goes through. */
    it('lets its own pop back to the transaction through', async () => {
      mockRouteParams.mockReturnValue({ returnToTransactionId: 'tx-1' });
      await render(
        <ContextForScreen>
          <BackupSuccessScreen />
        </ContextForScreen>,
      );
      await flushEffects();
      mockDispatch.mockClear();

      const preventDefault = await removeWith('POP_TO');

      expect(preventDefault).not.toHaveBeenCalled();
      expect(mockDispatch).not.toHaveBeenCalled();
    });

    it('stops listening once the screen is gone', async () => {
      const { unmount } = await render(
        <ContextForScreen>
          <BackupSuccessScreen />
        </ContextForScreen>,
      );
      await flushEffects();

      await unmount();

      expect(mockBeforeRemove).toBeNull();
    });
  });
});
