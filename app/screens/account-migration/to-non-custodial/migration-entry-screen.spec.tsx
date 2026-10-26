import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { MigrationEntryScreen } from '@app/screens/account-migration/to-non-custodial/migration-entry-screen';
import {
  markAppForegrounded,
  markMigrationReceiveChecked,
  resetMigrationReceiveWait,
  setMigrationReceiveOverdue,
} from '@app/screens/account-migration/utils/migration-receive-wait';
import {
  MigrationSupportOrigin,
  MigrationSupportReason,
  ServerMigrationFlow,
} from '@app/types/migration';
import { AccountType } from '@app/types/wallet';
import { render } from '@testing-library/react-native';

const mockReplace = jest.fn();
const mockGoBack = jest.fn();
let mockCanGoBack = true;

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    replace: mockReplace,
    goBack: mockGoBack,
    canGoBack: () => mockCanGoBack,
  }),
}));

let mockActiveAccountType: AccountType = AccountType.Custodial;
let mockRegistryLoading = false;

jest.mock('@app/hooks/use-account-registry', () => ({
  useAccountRegistry: () => ({
    activeAccount: { type: mockActiveAccountType },
    loading: mockRegistryLoading,
  }),
}));

const mockReplaceToCheckpoint = jest.fn();
let mockIsAtCommitPoint = false;
/** Kept alongside isAtCommitPoint so a screen wired back to the looser flag fails here
 *  instead of silently resuming a pre-commit checkpoint again (#4109). */
let mockHasResumableCheckpoint = false;
let mockIsStartConfirmed = false;
let mockCheckpointOwnerId: string | null = 'owner-1';
let mockCheckpointLoading = false;
let mockSelfCustodialDisabled = false;
/** Unlocked and not started by default, the state a fresh migration really reads; a test
 *  that needs the server holding a flow says so with holdFlowOnServer. */
let mockFlow: ServerMigrationFlow = ServerMigrationFlow.NotStarted;
let mockLockLoading = false;

jest.mock('@app/screens/account-migration/hooks/use-migration-lock', () => ({
  useMigrationLock: () => ({
    flow: mockFlow,
    loading: mockLockLoading,
    refetch: jest.fn(),
  }),
}));

loadLocale('en');
const LL = i18nObject('en');

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({ LL: mockLL }),
}));
const mockLL = LL;

/** The real receive-wait module, seeded the way the background resume publishes to it, so
 *  the routing is checked against the module's own rule rather than a stand-in for it. */
const makeReceiveOverdue = (): void => {
  setMigrationReceiveOverdue(true);
};

/** Overdue, and a check that started after the app last came back has looked and found
 *  nothing. */
const makeReceiveSupportDue = (): void => {
  setMigrationReceiveOverdue(true);
  markAppForegrounded(1_000);
  markMigrationReceiveChecked(2_000);
};

const mockToastShow = jest.fn();
jest.mock('@app/utils/toast', () => ({
  toastShow: (...args: readonly unknown[]) => mockToastShow(...args),
}));

jest.mock('@app/screens/account-migration/hooks', () => ({
  useMigrationCheckpoint: () => ({
    loading: mockCheckpointLoading,
    replaceToCheckpoint: mockReplaceToCheckpoint,
    isAtCommitPoint: mockIsAtCommitPoint,
    hasResumableCheckpoint: mockHasResumableCheckpoint,
    isStartConfirmed: mockIsStartConfirmed,
    checkpointOwnerId: mockCheckpointOwnerId,
  }),
  useSelfCustodialDisabled: () => mockSelfCustodialDisabled,
}));

let mockRemoteConfigReady = true;

jest.mock('@app/config/feature-flags-context', () => ({
  ...jest.requireActual('@app/config/feature-flags-context'),
  useFeatureFlags: () => ({
    remoteConfigReady: mockRemoteConfigReady,
    nonCustodialEnabled: true,
  }),
}));

/** The server reports a migration in progress: the account is locked into the flow. */
const holdFlowOnServer = (): void => {
  mockFlow = ServerMigrationFlow.Open;
};

describe('MigrationEntryScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCanGoBack = true;
    mockActiveAccountType = AccountType.Custodial;
    mockIsAtCommitPoint = false;
    mockHasResumableCheckpoint = false;
    mockIsStartConfirmed = false;
    mockCheckpointOwnerId = 'owner-1';
    resetMigrationReceiveWait();
    mockCheckpointLoading = false;
    mockSelfCustodialDisabled = false;
    mockFlow = ServerMigrationFlow.NotStarted;
    mockLockLoading = false;
    mockRemoteConfigReady = true;
    mockRegistryLoading = false;
  });

  it('renders nothing and starts the flow for a fresh migration', async () => {
    const { toJSON } = await render(<MigrationEntryScreen />);

    expect(toJSON()).toBeNull();
    expect(mockReplace).toHaveBeenCalledWith('accountMigrationStart');
  });

  it('resumes at the stored checkpoint once the flow reached the commit point', async () => {
    holdFlowOnServer();
    mockIsAtCommitPoint = true;
    mockHasResumableCheckpoint = true;

    await render(<MigrationEntryScreen />);

    expect(mockReplaceToCheckpoint).toHaveBeenCalledTimes(1);
    expect(mockReplace).not.toHaveBeenCalled();
  });

  /** The flow reopens at its first step, not at the backup screen the user walked away
   *  from, so a provisioned account alone no longer earns a resume (#4109). */
  it('restarts at the gate when the flow was left before the commit point', async () => {
    mockHasResumableCheckpoint = true;

    await render(<MigrationEntryScreen />);

    expect(mockReplace).toHaveBeenCalledWith('accountMigrationStart');
    expect(mockReplaceToCheckpoint).not.toHaveBeenCalled();
  });

  it('routes to the gate instead of resuming when the kill-switch is off', async () => {
    holdFlowOnServer();
    mockSelfCustodialDisabled = true;
    mockIsAtCommitPoint = true;

    await render(<MigrationEntryScreen />);

    expect(mockReplace).toHaveBeenCalledWith('accountMigrationStart');
    expect(mockReplaceToCheckpoint).not.toHaveBeenCalled();
  });

  it('waits for the remote config to resolve before dispatching', async () => {
    mockRemoteConfigReady = false;
    mockIsAtCommitPoint = true;

    await render(<MigrationEntryScreen />);

    expect(mockReplace).not.toHaveBeenCalled();
    expect(mockReplaceToCheckpoint).not.toHaveBeenCalled();
  });

  it('waits for the account registry to hydrate before dispatching', async () => {
    mockRegistryLoading = true;

    await render(<MigrationEntryScreen />);

    expect(mockReplace).not.toHaveBeenCalled();
    expect(mockReplaceToCheckpoint).not.toHaveBeenCalled();
  });

  it('waits for the checkpoint to load before dispatching', async () => {
    mockCheckpointLoading = true;

    await render(<MigrationEntryScreen />);

    expect(mockReplace).not.toHaveBeenCalled();
    expect(mockReplaceToCheckpoint).not.toHaveBeenCalled();
    expect(mockGoBack).not.toHaveBeenCalled();
  });

  it('bounces a self-custodial account back to the previous screen', async () => {
    mockActiveAccountType = AccountType.SelfCustodial;

    await render(<MigrationEntryScreen />);

    expect(mockGoBack).toHaveBeenCalledTimes(1);
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('bounces a self-custodial account home when there is nothing to go back to', async () => {
    mockActiveAccountType = AccountType.SelfCustodial;
    mockCanGoBack = false;

    await render(<MigrationEntryScreen />);

    expect(mockReplace).toHaveBeenCalledWith('Primary');
    expect(mockGoBack).not.toHaveBeenCalled();
  });

  describe('the server owns whether a migration is still open', () => {
    /** A device that left off on the commit screen: everything local says resume. */
    const arriveWithCommitPointCheckpoint = (): void => {
      mockIsAtCommitPoint = true;
      mockHasResumableCheckpoint = true;
    };

    it('resumes while the server still holds the flow', async () => {
      arriveWithCommitPointCheckpoint();
      holdFlowOnServer();

      await render(<MigrationEntryScreen />);

      expect(mockReplaceToCheckpoint).toHaveBeenCalledTimes(1);
      expect(mockReplace).not.toHaveBeenCalled();
    });

    it('starts over once support has cleared the flow, whatever the device remembers', async () => {
      arriveWithCommitPointCheckpoint();
      mockIsStartConfirmed = true;

      await render(<MigrationEntryScreen />);

      expect(mockReplace).toHaveBeenCalledWith('accountMigrationStart');
      expect(mockReplaceToCheckpoint).not.toHaveBeenCalled();
    });

    /**
     * The funds already moved and the swap into the new wallet is still pending on this
     * device; the background resume finishes it once they land. Resuming would ask the
     * server to start a migration it already finished and hand the user to support, and the
     * gate would walk them into a new run that drops the figure the swap waits on. So the
     * entry says the funds are on their way and leaves the flow alone.
     */
    describe('a completed migration this device has not swapped out of yet', () => {
      const arriveAwaitingSwap = (): void => {
        arriveWithCommitPointCheckpoint();
        mockFlow = ServerMigrationFlow.Completed;
      };

      it('says the funds are on their way and goes back, entering no flow', async () => {
        arriveAwaitingSwap();

        await render(<MigrationEntryScreen />);

        expect(mockToastShow).toHaveBeenCalledWith(
          expect.objectContaining({
            message: LL.AccountMigration.transferInProgress.body(),
          }),
        );
        expect(mockGoBack).toHaveBeenCalledTimes(1);
        expect(mockReplaceToCheckpoint).not.toHaveBeenCalled();
        expect(mockReplace).not.toHaveBeenCalled();
      });

      /** Overdue, but not yet confirmed missing by a check since the app came back: the
       *  user still goes back, told the wait is unusual rather than seconds old. */
      it('says the wait is taking longer while the overdue receive awaits a fresh check', async () => {
        arriveAwaitingSwap();
        makeReceiveOverdue();

        await render(<MigrationEntryScreen />);

        expect(mockToastShow).toHaveBeenCalledWith(
          expect.objectContaining({
            message: LL.AccountMigration.transferDelayed.body(),
          }),
        );
        expect(mockGoBack).toHaveBeenCalledTimes(1);
      });

      /** The look that found nothing began before the app came back: it says nothing about
       *  the funds now (timers stop in the background), so the user is told, not handed over. */
      it('keeps the notice while the only empty look predates the return to the app', async () => {
        arriveAwaitingSwap();
        setMigrationReceiveOverdue(true);
        markMigrationReceiveChecked(1_000);
        markAppForegrounded(2_000);

        await render(<MigrationEntryScreen />);

        expect(mockToastShow).toHaveBeenCalledWith(
          expect.objectContaining({
            message: LL.AccountMigration.transferDelayed.body(),
          }),
        );
        expect(mockReplace).not.toHaveBeenCalled();
      });

      it('goes home when there is nothing to go back to', async () => {
        arriveAwaitingSwap();
        mockCanGoBack = false;

        await render(<MigrationEntryScreen />);

        expect(mockReplace).toHaveBeenCalledWith('Primary');
        expect(mockReplaceToCheckpoint).not.toHaveBeenCalled();
      });

      /** Past the notice window, and still missing on a check taken since the app came
       *  back, the funds are genuinely late: support takes over, with the delayed reason. */
      it('hands a receive that is genuinely late to support instead', async () => {
        arriveAwaitingSwap();
        makeReceiveSupportDue();

        await render(<MigrationEntryScreen />);

        expect(mockReplace).toHaveBeenCalledWith('accountMigrationContactSupport', {
          reason: MigrationSupportReason.ReceiveDelayed,
          origin: MigrationSupportOrigin.Resume,
          custodialAccountId: 'owner-1',
        });
        expect(mockToastShow).not.toHaveBeenCalled();
        expect(mockGoBack).not.toHaveBeenCalled();
      });

      /** A disabled stack shows the unavailable screen at the gate, whatever the phase. */
      it('leaves the kill-switch in charge', async () => {
        arriveAwaitingSwap();
        mockSelfCustodialDisabled = true;

        await render(<MigrationEntryScreen />);

        expect(mockReplace).toHaveBeenCalledWith('accountMigrationStart');
        expect(mockToastShow).not.toHaveBeenCalled();
      });
    });

    /** A dollar balance holds the start back after the commit screen recorded its step, and
     *  the conversion that empties it returns here: not started means not started yet, and
     *  the commit screen is where it starts. */
    it('returns to the commit screen when the server never accepted the start', async () => {
      arriveWithCommitPointCheckpoint();
      mockIsStartConfirmed = false;

      await render(<MigrationEntryScreen />);

      expect(mockReplaceToCheckpoint).toHaveBeenCalledTimes(1);
      expect(mockReplace).not.toHaveBeenCalled();
    });

    it('waits for the server rather than resuming on a stale record', async () => {
      arriveWithCommitPointCheckpoint();
      holdFlowOnServer();
      mockLockLoading = true;

      await render(<MigrationEntryScreen />);

      expect(mockReplaceToCheckpoint).not.toHaveBeenCalled();
      expect(mockReplace).not.toHaveBeenCalled();
    });

    /** The gate blocks a failed read with a retry, so nothing is decided on a guess. */
    it('hands an unanswered read to the gate instead of resuming on a guess', async () => {
      arriveWithCommitPointCheckpoint();
      mockFlow = ServerMigrationFlow.Unanswered;

      await render(<MigrationEntryScreen />);

      expect(mockReplace).toHaveBeenCalledWith('accountMigrationStart');
      expect(mockReplaceToCheckpoint).not.toHaveBeenCalled();
    });

    /** Unlike a failed read, a phase this build does not know comes back the same on every
     *  retry, and the gate would only walk the user to the same dead end: support. */
    it('hands a phase this build does not know to support', async () => {
      arriveWithCommitPointCheckpoint();
      mockFlow = ServerMigrationFlow.Unrecognised;

      await render(<MigrationEntryScreen />);

      expect(mockReplace).toHaveBeenCalledWith('accountMigrationContactSupport', {
        reason: MigrationSupportReason.StatusUnrecognised,
        origin: MigrationSupportOrigin.Resume,
        custodialAccountId: 'owner-1',
      });
      expect(mockReplace).not.toHaveBeenCalledWith('accountMigrationStart');
      expect(mockReplaceToCheckpoint).not.toHaveBeenCalled();
    });

    /** Before the commit point there is no run for the phase to say anything about. */
    it('starts a pre-commit flow at the gate whatever phase the server reports', async () => {
      mockFlow = ServerMigrationFlow.Unrecognised;

      await render(<MigrationEntryScreen />);

      expect(mockReplace).toHaveBeenCalledWith('accountMigrationStart');
    });
  });
});
