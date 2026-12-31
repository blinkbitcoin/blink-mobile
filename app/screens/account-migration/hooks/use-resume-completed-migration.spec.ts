import { MigrationStatus } from '@app/graphql/generated';
import { useResumeCompletedMigration } from '@app/screens/account-migration/hooks/use-resume-completed-migration';
import { MigrationCompletion } from '@app/types/migration';
import { act, renderHook } from '@testing-library/react-native';
import type { AppStateStatus } from 'react-native';

import { flushEffects } from '../../../../__tests__/helpers/flush-effects';

const mockCompleteMigration = jest.fn();
const mockUseMigrationStatus = jest.fn();
const mockReportError = jest.fn();
const mockNavigate = jest.fn();

/** A single stable object, as React Navigation's own useNavigation returns: a fresh one
 *  per render would change the effect's navigation dependency and re-run it on every
 *  render, which production never does. */
const mockNavigation = { navigate: mockNavigate };

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => mockNavigation,
}));

let mockStatus: MigrationStatus | null = MigrationStatus.Completed;
let mockMigrationAccountId: string | null = 'sc-account-1';
let mockMigrationLoading = false;
let mockCustodialAccountId: string | null = 'custodial-1';

/** The swap function the hook receives. Its identity can change between renders in
 *  production (a wallet-registry refresh rebuilds it); a test can point it elsewhere to
 *  force the effect to re-run while the first swap is still in flight. */
let mockCompleteMigrationRef: () => Promise<MigrationCompletion> = mockCompleteMigration;

jest.mock('@app/screens/account-migration/hooks/use-complete-migration', () => ({
  useCompleteMigration: () => ({
    migrationAccountId: mockMigrationAccountId,
    migrationExpectedReceiveSats: 21000,
    custodialAccountId: mockCustodialAccountId,
    migrationLoading: mockMigrationLoading,
    completeMigration: mockCompleteMigrationRef,
  }),
}));

/** Confirmed by default so the server phase stays the deciding voice in the existing
 *  cases; the receive-gate cases below flip it. */
let mockReceiveConfirmation: {
  isReceiveConfirmed: boolean;
  isReceiveDelayed: boolean;
  /** Only the timeout-release case sets this apart from the confirmation. */
  isReceiveProven?: boolean;
} = { isReceiveConfirmed: true, isReceiveDelayed: false };
const mockUseReceiveConfirmation = jest.fn();
const mockRecheck = jest.fn();

jest.mock('@app/screens/account-migration/hooks/use-migration-receive-confirmation', () => ({
  useMigrationReceiveConfirmation: (args: unknown) => {
    mockUseReceiveConfirmation(args);
    return {
      isReceiveProven: mockReceiveConfirmation.isReceiveConfirmed,
      recheck: mockRecheck,
      ...mockReceiveConfirmation,
    };
  },
}));

jest.mock('@app/screens/account-migration/hooks/use-migration-status', () => ({
  useMigrationStatus: (options: unknown) => {
    mockUseMigrationStatus(options);
    return { status: mockStatus, loading: false };
  },
}));

const mockLoadReceiveDelayedSince = jest.fn();
const mockSaveReceiveDelayedSince = jest.fn();

jest.mock('@app/screens/account-migration/utils/migration-receive-delay-storage', () => ({
  loadReceiveDelayedSince: (accountId: string) => mockLoadReceiveDelayedSince(accountId),
  saveReceiveDelayedSince: (accountId: string, delayedSince: number) =>
    mockSaveReceiveDelayedSince(accountId, delayedSince),
}));

const mockSetMigrationReceiveOverdue = jest.fn();
const mockMarkAppForegrounded = jest.fn();
const mockMarkMigrationReceiveChecked = jest.fn();
const mockResetMigrationReceiveWait = jest.fn();

jest.mock('@app/screens/account-migration/utils/migration-receive-wait', () => ({
  setMigrationReceiveOverdue: (isOverdue: boolean) => mockSetMigrationReceiveOverdue(isOverdue),
  markAppForegrounded: () => mockMarkAppForegrounded(),
  markMigrationReceiveChecked: (startedAt: number) => mockMarkMigrationReceiveChecked(startedAt),
  resetMigrationReceiveWait: () => mockResetMigrationReceiveWait(),
}));

jest.mock('@app/utils/error-logging', () => ({
  ...jest.requireActual('@app/utils/error-logging'),
  reportError: (operation: string, err: unknown) => mockReportError(operation, err),
}));

const mockAppStateListeners: ((state: AppStateStatus) => void)[] = [];

jest.mock('react-native/Libraries/AppState/AppState', () => ({
  __esModule: true,
  default: {
    addEventListener: (event: string, handler: (state: AppStateStatus) => void) => {
      if (event !== 'change') {
        throw new Error(`Trying to subscribe to unknown event: ${event}`);
      }
      mockAppStateListeners.push(handler);
      return {
        remove: () => {
          const index = mockAppStateListeners.indexOf(handler);
          if (index !== -1) {
            mockAppStateListeners.splice(index, 1);
          }
        },
      };
    },
  },
}));

const foregroundApp = async () => {
  await act(async () => {
    mockAppStateListeners.forEach((listener) => {
      listener('active');
    });
  });
};

/** Mirrored, not imported: reading them from the source would let a removal pass. */
const DEFERRED_CLOSE_RETRY_DELAY_MS = 5 * 60 * 1000;
const MAX_DEFERRED_CLOSE_TIMER_RETRIES = 3;

/** `flushEffects` settles through `setImmediate`, which a faked clock would swallow. */
const withFakeTimers = () => jest.useFakeTimers({ doNotFake: ['setImmediate'] });

const advanceToNextCloseRetry = async () => {
  await act(async () => {
    jest.advanceTimersByTime(DEFERRED_CLOSE_RETRY_DELAY_MS);
  });
  await flushEffects();
};

describe('useResumeCompletedMigration', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAppStateListeners.length = 0;
    mockStatus = MigrationStatus.Completed;
    mockMigrationAccountId = 'sc-account-1';
    mockMigrationLoading = false;
    mockCustodialAccountId = 'custodial-1';
    mockCompleteMigrationRef = mockCompleteMigration;
    mockCompleteMigration.mockResolvedValue(MigrationCompletion.Completed);
    mockReceiveConfirmation = { isReceiveConfirmed: true, isReceiveDelayed: false };
    mockLoadReceiveDelayedSince.mockResolvedValue(null);
    mockSaveReceiveDelayedSince.mockResolvedValue(undefined);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  /**
   * The transfer ends in two steps and only the transfer screen watches for the first, so
   * an app killed between them would open on the emptied custodial account with the
   * funded wallet unused in the switcher.
   */
  it('finishes a swap the device never ran', async () => {
    await renderHook(() => useResumeCompletedMigration());
    await flushEffects();

    expect(mockCompleteMigration).toHaveBeenCalledTimes(1);
  });

  it('swaps once per launch, however often it re-renders', async () => {
    const { rerender } = await renderHook(() => useResumeCompletedMigration());
    await flushEffects();
    await rerender({});
    await rerender({});
    await flushEffects();

    expect(mockCompleteMigration).toHaveBeenCalledTimes(1);
  });

  it('leaves a migration the server has not finished alone', async () => {
    mockStatus = MigrationStatus.Transferring;
    await renderHook(() => useResumeCompletedMigration());
    await flushEffects();

    expect(mockCompleteMigration).not.toHaveBeenCalled();
  });

  /** The fix for #4102 covers the relaunch path too: a COMPLETED found at launch must
   *  not swap into a wallet whose funds are still in transit. No swap this session is
   *  fine — the custodial session stays intact and the gate keeps checking. */
  it('holds the swap while the receive is unconfirmed', async () => {
    mockReceiveConfirmation = { isReceiveConfirmed: false, isReceiveDelayed: false };
    await renderHook(() => useResumeCompletedMigration());
    await flushEffects();

    expect(mockCompleteMigration).not.toHaveBeenCalled();
  });

  it('finishes the swap once the receive confirms', async () => {
    mockReceiveConfirmation = { isReceiveConfirmed: false, isReceiveDelayed: false };
    const { rerender } = await renderHook(() => useResumeCompletedMigration());
    await flushEffects();
    expect(mockCompleteMigration).not.toHaveBeenCalled();

    mockReceiveConfirmation = { isReceiveConfirmed: true, isReceiveDelayed: false };
    await rerender({});
    await flushEffects();

    expect(mockCompleteMigration).toHaveBeenCalledTimes(1);
  });

  /** The completion spends this on the account deletion: a gate opened by the notice
   *  window rather than a landed payment must not delete the custodial account. */
  it('tells the completion whether the receive was actually seen', async () => {
    mockReceiveConfirmation = {
      isReceiveConfirmed: true,
      isReceiveProven: false,
      isReceiveDelayed: false,
    };
    await renderHook(() => useResumeCompletedMigration());
    await flushEffects();

    expect(mockCompleteMigration).toHaveBeenCalledWith({ isReceiveProven: false });
  });

  /** Each look at the wallet opens a whole SDK connection, so the gate stays off until
   *  the server reports the drain paid out. */
  it('keeps the receive gate off until the server completes', async () => {
    mockStatus = MigrationStatus.Transferring;
    await renderHook(() => useResumeCompletedMigration());
    await flushEffects();

    expect(mockUseReceiveConfirmation).toHaveBeenLastCalledWith({
      selfCustodialAccountId: 'sc-account-1',
      expectedReceiveSats: 21000,
      skip: true,
      onWalletChecked: expect.any(Function),
      wasDelayedEarlier: false,
    });
  });

  it('arms the receive gate once the server has completed', async () => {
    await renderHook(() => useResumeCompletedMigration());
    await flushEffects();

    expect(mockUseReceiveConfirmation).toHaveBeenLastCalledWith({
      selfCustodialAccountId: 'sc-account-1',
      expectedReceiveSats: 21000,
      skip: false,
      onWalletChecked: expect.any(Function),
      wasDelayedEarlier: false,
    });
  });

  it('waits for the checkpoint before deciding there is a swap to finish', async () => {
    mockMigrationLoading = true;
    await renderHook(() => useResumeCompletedMigration());
    await flushEffects();

    expect(mockCompleteMigration).not.toHaveBeenCalled();
  });

  /** This path has no screen of its own to say the wait is unusual, so the crossing is at
   *  least reported rather than leaving a stuck receive invisible. */
  it('reports a receive that has not landed within the notice window', async () => {
    mockReceiveConfirmation = { isReceiveConfirmed: false, isReceiveDelayed: true };
    await renderHook(() => useResumeCompletedMigration());
    await flushEffects();

    expect(mockReportError).toHaveBeenCalledWith(
      'Migration resume receive delayed',
      expect.any(Error),
    );
  });

  it('reports the delayed receive once, however often it re-renders', async () => {
    mockReceiveConfirmation = { isReceiveConfirmed: false, isReceiveDelayed: true };
    const { rerender } = await renderHook(() => useResumeCompletedMigration());
    await flushEffects();
    await rerender({});
    await rerender({});
    await flushEffects();

    expect(mockReportError).toHaveBeenCalledTimes(1);
  });

  /** The hook outlives an account switch, so a second migration's late receive in the same
   *  session is reported as its own. */
  it("reports another wallet's delayed receive as well", async () => {
    mockReceiveConfirmation = { isReceiveConfirmed: false, isReceiveDelayed: true };
    const { rerender } = await renderHook(() => useResumeCompletedMigration());
    await flushEffects();

    mockMigrationAccountId = 'sc-account-2';
    await rerender({});
    await flushEffects();

    const delayReports = mockReportError.mock.calls.filter(
      ([operation]) => operation === 'Migration resume receive delayed',
    );
    expect(delayReports).toHaveLength(2);
  });

  /** A relaunch mid-wait picks the wait up where the last session left it, rather than
   *  spending another full window on "on its way". */
  describe('a receive an earlier session already saw run late', () => {
    const lastCallArgs = () =>
      mockUseReceiveConfirmation.mock.calls[
        mockUseReceiveConfirmation.mock.calls.length - 1
      ][0] as { wasDelayedEarlier?: boolean };

    it("tells the receive gate, for this migration's wallet", async () => {
      mockLoadReceiveDelayedSince.mockResolvedValue(1_700_000_000_000);

      await renderHook(() => useResumeCompletedMigration());
      await flushEffects();

      expect(mockLoadReceiveDelayedSince).toHaveBeenCalledWith('sc-account-1');
      expect(lastCallArgs().wasDelayedEarlier).toBe(true);
    });

    it('leaves the window alone when no session saw it run late', async () => {
      await renderHook(() => useResumeCompletedMigration());
      await flushEffects();

      expect(mockLoadReceiveDelayedSince).toHaveBeenCalledWith('sc-account-1');
      expect(lastCallArgs().wasDelayedEarlier).toBe(false);
    });

    it('records the delay the first time the window runs out', async () => {
      mockReceiveConfirmation = { isReceiveConfirmed: false, isReceiveDelayed: true };

      await renderHook(() => useResumeCompletedMigration());
      await flushEffects();

      expect(mockSaveReceiveDelayedSince).toHaveBeenCalledWith('sc-account-1', expect.any(Number));
    });

    it('does not record it again once an earlier session did', async () => {
      mockLoadReceiveDelayedSince.mockResolvedValue(1_700_000_000_000);
      mockReceiveConfirmation = { isReceiveConfirmed: false, isReceiveDelayed: true };

      await renderHook(() => useResumeCompletedMigration());
      await flushEffects();

      expect(lastCallArgs().wasDelayedEarlier).toBe(true);
      expect(mockSaveReceiveDelayedSince).not.toHaveBeenCalled();
    });

    /** Not even before the store answers: a write then would replace the earlier moment
     *  with this launch's. */
    it('waits for the stored delay before recording one', async () => {
      mockLoadReceiveDelayedSince.mockReturnValue(
        new Promise<number | null>(() => {
          /* never answers */
        }),
      );
      mockReceiveConfirmation = { isReceiveConfirmed: false, isReceiveDelayed: true };

      await renderHook(() => useResumeCompletedMigration());
      await flushEffects();

      expect(mockLoadReceiveDelayedSince).toHaveBeenCalledWith('sc-account-1');
      expect(mockSaveReceiveDelayedSince).not.toHaveBeenCalled();
    });
  });

  it('stays quiet while the wait is still inside the notice window', async () => {
    mockReceiveConfirmation = { isReceiveConfirmed: false, isReceiveDelayed: false };
    await renderHook(() => useResumeCompletedMigration());
    await flushEffects();

    expect(mockReportError).not.toHaveBeenCalled();
  });

  /** Nobody who cannot act on the answer should be asking for it on every launch. */
  it('does not ask the server when no checkpoint says a migration is unfinished', async () => {
    mockMigrationAccountId = null;
    await renderHook(() => useResumeCompletedMigration());
    await flushEffects();

    expect(mockUseMigrationStatus).toHaveBeenCalledWith({ skip: true });
    expect(mockCompleteMigration).not.toHaveBeenCalled();
  });

  it('asks the server when a checkpoint says one is unfinished', async () => {
    await renderHook(() => useResumeCompletedMigration());
    await flushEffects();

    expect(mockUseMigrationStatus).toHaveBeenCalledWith({ skip: false });
  });

  /** The funds have already landed, so a transient failure (a briefly locked keystore)
   *  is retried a few times rather than stranding the user, and each attempt is reported. */
  it('retries a throwing swap a bounded number of times', async () => {
    mockCompleteMigration.mockRejectedValue(new Error('keystore locked'));
    await renderHook(() => useResumeCompletedMigration());
    await flushEffects();

    expect(mockCompleteMigration).toHaveBeenCalledTimes(3);
    expect(mockReportError).toHaveBeenLastCalledWith(
      'Migration resume swap',
      expect.objectContaining({ message: 'keystore locked' }),
    );
  });

  /** A completed swap is the funds landing on this device: the checkpoint clears and
   *  nobody is sent anywhere. */
  it('does not hand over when the swap succeeds', async () => {
    await renderHook(() => useResumeCompletedMigration());
    await flushEffects();

    expect(mockNavigate).not.toHaveBeenCalled();
    expect(mockReportError).not.toHaveBeenCalled();
  });

  /**
   * An account-missing swap is the reinstall case: the migration finished server-side,
   * but the destination self-custodial account is no longer on this device, so no retry
   * can finish it and the user is handed to support with a reason that names exactly that.
   */
  it('hands over to support when the destination account is not on the device', async () => {
    mockCompleteMigration.mockResolvedValue(MigrationCompletion.AccountMissing);
    await renderHook(() => useResumeCompletedMigration());
    await flushEffects();

    expect(mockReportError).toHaveBeenCalledWith(
      'Migration resume without destination account',
      expect.any(Error),
    );
    expect(mockNavigate).toHaveBeenCalledWith('accountMigrationContactSupport', {
      reason: 'self-custodial-account-not-on-device',
      origin: 'resume',
      custodialAccountId: mockCustodialAccountId,
    });
  });

  /** Backing out of support returns to this launch's tree, which re-enters the effect (a
   *  wallet-registry refresh rebuilds completeMigration); the handover is one event, so it
   *  fires once however often the effect re-runs. */
  it('hands over to support only once', async () => {
    mockCompleteMigration.mockResolvedValue(MigrationCompletion.AccountMissing);
    const secondSwap = jest.fn().mockResolvedValue(MigrationCompletion.AccountMissing);

    const { rerender } = await renderHook(() => useResumeCompletedMigration());
    await flushEffects();
    expect(mockNavigate).toHaveBeenCalledTimes(1);

    mockCompleteMigrationRef = secondSwap;
    await rerender({});
    await flushEffects();

    expect(secondSwap).not.toHaveBeenCalled();
    expect(mockNavigate).toHaveBeenCalledTimes(1);
  });

  /** A retry that succeeds stops there: the swap clears the checkpoint, so there is
   *  nothing left to finish. */
  it('stops retrying once a swap succeeds', async () => {
    mockCompleteMigration
      .mockRejectedValueOnce(new Error('keystore locked'))
      .mockImplementationOnce(async () => {
        mockMigrationAccountId = null;
        return MigrationCompletion.Completed;
      });
    await renderHook(() => useResumeCompletedMigration());
    await flushEffects();

    expect(mockCompleteMigration).toHaveBeenCalledTimes(2);
  });

  /** An unsettled close is a dropped connection, and the attempt budget exists for a briefly
   *  locked keystore: three calls against the same dead network would land within
   *  milliseconds of each other and spend the launch for nothing. */
  it('tries an unsettled close once per launch instead of burning the attempts', async () => {
    mockCompleteMigration.mockResolvedValue(MigrationCompletion.CloseUnavailable);
    await renderHook(() => useResumeCompletedMigration());
    await flushEffects();

    expect(mockCompleteMigration).toHaveBeenCalledTimes(1);
  });

  /** Nothing is lost: the custodial session keeps working, the provisioned account is
   *  already in the switcher, and the next launch tries the close again. */
  it('neither hands over nor reports when the close is deferred', async () => {
    mockCompleteMigration.mockResolvedValue(MigrationCompletion.CloseUnavailable);
    await renderHook(() => useResumeCompletedMigration());
    await flushEffects();

    expect(mockNavigate).not.toHaveBeenCalled();
    expect(mockReportError).not.toHaveBeenCalled();
  });

  it('does not retry a deferred close when the effect re-runs', async () => {
    mockCompleteMigration.mockResolvedValue(MigrationCompletion.CloseUnavailable);
    const secondSwap = jest.fn().mockResolvedValue(MigrationCompletion.Completed);

    const { rerender } = await renderHook(() => useResumeCompletedMigration());
    await flushEffects();

    mockCompleteMigrationRef = secondSwap;
    await rerender({});
    await flushEffects();

    expect(secondSwap).not.toHaveBeenCalled();
  });

  /** The close failed on a dropped connection, and coming back to the app is the moment that
   *  most often means the connection is back. Waiting for the OS to kill the process instead
   *  would leave the user on the emptied custodial account with no retry and no message. */
  it('retries a deferred close when the app returns to the foreground', async () => {
    mockCompleteMigration.mockResolvedValue(MigrationCompletion.CloseUnavailable);
    await renderHook(() => useResumeCompletedMigration());
    await flushEffects();
    expect(mockCompleteMigration).toHaveBeenCalledTimes(1);

    mockCompleteMigration.mockResolvedValue(MigrationCompletion.Completed);
    await foregroundApp();
    await flushEffects();

    expect(mockCompleteMigration).toHaveBeenCalledTimes(2);
  });

  it('retries a deferred close on a timer while the app stays foregrounded', async () => {
    withFakeTimers();
    mockCompleteMigration.mockResolvedValue(MigrationCompletion.CloseUnavailable);
    await renderHook(() => useResumeCompletedMigration());
    await flushEffects();
    expect(mockCompleteMigration).toHaveBeenCalledTimes(1);

    mockCompleteMigration.mockResolvedValue(MigrationCompletion.Completed);
    await advanceToNextCloseRetry();

    expect(mockCompleteMigration).toHaveBeenCalledTimes(2);
  });

  it('stops the timed retries once the budget is spent', async () => {
    withFakeTimers();
    mockCompleteMigration.mockResolvedValue(MigrationCompletion.CloseUnavailable);
    await renderHook(() => useResumeCompletedMigration());
    await flushEffects();

    const beyondTheBudget = MAX_DEFERRED_CLOSE_TIMER_RETRIES + 2;
    for (let round = 0; round < beyondTheBudget; round += 1) {
      await advanceToNextCloseRetry();
    }

    expect(mockCompleteMigration).toHaveBeenCalledTimes(1 + MAX_DEFERRED_CLOSE_TIMER_RETRIES);
  });

  /** The retry is armed by a deferral, not by every trip through the app switcher. */
  it('does not re-run a completed swap on the next foreground', async () => {
    await renderHook(() => useResumeCompletedMigration());
    await flushEffects();

    await foregroundApp();
    await flushEffects();

    expect(mockCompleteMigration).toHaveBeenCalledTimes(1);
  });

  /** Foregrounding cannot undo a handover: the outcome was terminal, and a second ticket
   *  for the same migration is noise support has to sort through. */
  it('does not reopen a handover on the next foreground', async () => {
    mockCompleteMigration.mockResolvedValue(MigrationCompletion.CloseRefused);
    await renderHook(() => useResumeCompletedMigration());
    await flushEffects();
    expect(mockNavigate).toHaveBeenCalledTimes(1);

    await foregroundApp();
    await flushEffects();

    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockCompleteMigration).toHaveBeenCalledTimes(1);
  });

  /** The deletion cap: the migration finished, but the emptied custodial account stays open
   *  until support removes it, and no retry changes that. */
  it('hands over to support when the close is refused for good', async () => {
    mockCompleteMigration.mockResolvedValue(MigrationCompletion.CloseRefused);
    await renderHook(() => useResumeCompletedMigration());
    await flushEffects();

    expect(mockCompleteMigration).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith('accountMigrationContactSupport', {
      reason: 'custodial-account-close-refused',
      origin: 'resume',
      custodialAccountId: mockCustodialAccountId,
    });
  });

  /** The owner query can still be unresolved on a resume launch; the handover goes out
   *  regardless, just without an id to name. */
  it('hands over without an id when the custodial owner is unknown', async () => {
    mockCustodialAccountId = null;
    mockCompleteMigration.mockResolvedValue(MigrationCompletion.CloseRefused);
    await renderHook(() => useResumeCompletedMigration());
    await flushEffects();

    expect(mockNavigate).toHaveBeenCalledWith('accountMigrationContactSupport', {
      reason: 'custodial-account-close-refused',
      origin: 'resume',
      custodialAccountId: undefined,
    });
  });

  /** The refusal is the server's settled answer, not a defect worth a crash report. */
  it('does not report a refused close', async () => {
    mockCompleteMigration.mockResolvedValue(MigrationCompletion.CloseRefused);
    await renderHook(() => useResumeCompletedMigration());
    await flushEffects();

    expect(mockReportError).not.toHaveBeenCalled();
  });

  /** The switch is exhaustive at compile time, so this only happens to a build running
   *  against a completion it does not know about. Reporting it beats the silence of an
   *  if-chain's fallthrough, which would hand the user a ticket under the wrong reason. */
  it('reports an outcome it does not recognise instead of handing over', async () => {
    mockCompleteMigration.mockResolvedValue('newly-added-outcome' as MigrationCompletion);
    await renderHook(() => useResumeCompletedMigration());
    await flushEffects();

    expect(mockReportError).toHaveBeenCalledWith(
      'Migration resume unhandled completion',
      expect.objectContaining({
        message: 'Unhandled completion: newly-added-outcome',
      }),
    );
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  /** The effect can re-run while a swap is still in flight (a wallet-registry refresh
   *  changes completeMigration's identity); the in-flight ref makes that second run a
   *  no-op, so the session is never discarded twice. */
  it('does not start a second swap while one is still in flight', async () => {
    let settle: (value: MigrationCompletion) => void = () => undefined;
    mockCompleteMigration.mockReturnValue(
      new Promise<MigrationCompletion>((resolve) => {
        settle = resolve;
      }),
    );
    const secondSwap = jest.fn().mockResolvedValue(MigrationCompletion.Completed);

    const { rerender } = await renderHook(() => useResumeCompletedMigration());
    await flushEffects();
    expect(mockCompleteMigration).toHaveBeenCalledTimes(1);

    mockCompleteMigrationRef = secondSwap;
    await rerender({});
    await flushEffects();

    expect(secondSwap).not.toHaveBeenCalled();

    await act(async () => {
      settle(MigrationCompletion.Completed);
    });
  });

  /** The migration entry and steps cannot see this hook; they read the overdue receive
   *  from the shared record it keeps up to date. */
  describe('the overdue receive it shares', () => {
    it('publishes a receive that has not landed within the notice window', async () => {
      mockReceiveConfirmation = { isReceiveConfirmed: false, isReceiveDelayed: true };
      await renderHook(() => useResumeCompletedMigration());
      await flushEffects();

      expect(mockSetMigrationReceiveOverdue).toHaveBeenLastCalledWith(true);
    });

    it('publishes a receive that is not overdue', async () => {
      await renderHook(() => useResumeCompletedMigration());
      await flushEffects();

      expect(mockSetMigrationReceiveOverdue).toHaveBeenLastCalledWith(false);
    });

    /** A receive that lands late must not leave a tap on Migrate handed to support while
     *  the swap, or a deferred close behind it, is still finishing on its own. */
    it('withdraws it once the receive lands after the notice window', async () => {
      mockReceiveConfirmation = { isReceiveConfirmed: false, isReceiveDelayed: true };
      const { rerender } = await renderHook(() => useResumeCompletedMigration());
      await flushEffects();
      expect(mockSetMigrationReceiveOverdue).toHaveBeenLastCalledWith(true);

      mockReceiveConfirmation = { isReceiveConfirmed: true, isReceiveDelayed: false };
      await rerender({});
      await flushEffects();

      expect(mockSetMigrationReceiveOverdue).toHaveBeenLastCalledWith(false);
    });

    it('withdraws it when the watch goes away', async () => {
      mockReceiveConfirmation = { isReceiveConfirmed: false, isReceiveDelayed: true };
      const { unmount } = await renderHook(() => useResumeCompletedMigration());
      await flushEffects();

      await unmount();

      expect(mockResetMigrationReceiveWait).toHaveBeenCalledTimes(1);
    });

    /** Through the gate's own report, so only a look that reached the wallet is shared;
     *  the composed behaviour is driven end to end in the receive-wait spec beside this. */
    it('shares each look at the wallet the gate reports', async () => {
      await renderHook(() => useResumeCompletedMigration());
      await flushEffects();

      const [{ onWalletChecked }] = mockUseReceiveConfirmation.mock.lastCall as [
        { onWalletChecked: (startedAt: number) => void },
      ];
      onWalletChecked(1234);

      expect(mockMarkMigrationReceiveChecked).toHaveBeenCalledWith(1234);
    });

    /** Marked first, so the look it asks for counts as one taken since the app came
     *  back: the other order leaves the overdue flag waiting on the check after. */
    it('asks for a fresh receive check on each return, after recording it', async () => {
      await renderHook(() => useResumeCompletedMigration());
      await flushEffects();

      await foregroundApp();

      expect(mockRecheck).toHaveBeenCalledTimes(1);
      const [markedAt] = mockMarkAppForegrounded.mock.invocationCallOrder;
      const [recheckedAt] = mockRecheck.mock.invocationCallOrder;
      expect(markedAt).toBeLessThan(recheckedAt);
    });

    /** One listener for the receive and the deferred close: two would each have to repeat
     *  the "became active" filter, and the order between them would be nobody's to keep. */
    it('watches the foreground through one listener', async () => {
      await renderHook(() => useResumeCompletedMigration());
      await flushEffects();

      expect(mockAppStateListeners).toHaveLength(1);
    });

    it('records each return to the foreground', async () => {
      await renderHook(() => useResumeCompletedMigration());
      await flushEffects();

      await foregroundApp();

      expect(mockMarkAppForegrounded).toHaveBeenCalledTimes(1);
    });

    it('does not record the app leaving the foreground', async () => {
      await renderHook(() => useResumeCompletedMigration());
      await flushEffects();

      await act(async () => {
        for (const listener of mockAppStateListeners) listener('background');
      });

      expect(mockMarkAppForegrounded).not.toHaveBeenCalled();
      expect(mockRecheck).not.toHaveBeenCalled();
    });
  });
});
