import { MigrationStatus } from '@app/graphql/generated';
import {
  resetMigrationCommitRecords,
  useMigrationTransfer,
} from '@app/screens/account-migration/hooks/use-migration-transfer';
import { MigrationSdkStatus } from '@app/self-custodial/migration-transfer-request';
import { MigrationSupportReason } from '@app/types/migration';
import { act, renderHook } from '@testing-library/react-native';

import { networkFailure } from '../../../../__tests__/helpers/apollo-errors';
import { flushEffects } from '../../../../__tests__/helpers/flush-effects';

const mockBuildTransferRequest = jest.fn();
const mockCommitMigration = jest.fn();
const mockReportError = jest.fn();
const mockIsDeviceClockSkewed = jest.fn();
const mockCurrentProofTimestamp = jest.fn();
let mockStatus: MigrationStatus | null = MigrationStatus.InProgress;
let mockRefetchStatus: () => Promise<MigrationStatus | null> = () => Promise.resolve(mockStatus);

jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useMigrationCommitMutation: () => [mockCommitMigration],
}));

const mockUseMigrationStatus = jest.fn();

jest.mock('@app/screens/account-migration/hooks/use-migration-status', () => ({
  useMigrationStatus: (options: unknown) => {
    mockUseMigrationStatus(options);
    return {
      status: mockStatus,
      loading: false,
      refetch: () => mockRefetchStatus(),
    };
  },
}));

jest.mock('@app/self-custodial/migration-transfer-request', () => ({
  ...jest.requireActual('@app/self-custodial/migration-transfer-request'),
  buildMigrationTransferRequest: (args: unknown) => mockBuildTransferRequest(args),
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

jest.mock('@app/screens/account-migration/hooks/use-migration-receive-confirmation', () => ({
  useMigrationReceiveConfirmation: (args: unknown) => {
    mockUseReceiveConfirmation(args);
    return {
      isReceiveProven: mockReceiveConfirmation.isReceiveConfirmed,
      ...mockReceiveConfirmation,
    };
  },
}));

jest.mock('@app/self-custodial/hooks/use-spark-network', () => ({
  useSparkNetwork: () => 'regtest',
}));

jest.mock('@app/config/feature-flags-context', () => ({
  ...jest.requireActual('@app/config/feature-flags-context'),
  useRemoteConfig: () => ({ selfCustodialDepositClaimLeewayVbyte: 1 }),
}));

jest.mock('@app/utils/error-logging', () => ({
  ...jest.requireActual('@app/utils/error-logging'),
  reportError: (operation: string, err: unknown) => mockReportError(operation, err),
}));

jest.mock('@app/graphql/server-time', () => ({
  isDeviceClockSkewed: () => mockIsDeviceClockSkewed(),
}));

jest.mock('@app/screens/account-migration/utils/migration-proof', () => ({
  ...jest.requireActual('@app/screens/account-migration/utils/migration-proof'),
  currentProofTimestamp: () => mockCurrentProofTimestamp(),
}));

const collectedRequest = {
  sparkInvoice: 'lnbcrt1invoice',
  sparkPubkey: '03abc',
  proofSignature: 'deadbeef',
};

/** A dropped connection: an Apollo error carrying a truthy networkError, the same shape
 *  isNetworkFailure keys on, as opposed to a plain throw the server actually answered. */
const networkError = () => networkFailure('offline');

type CommitAnswer = { data: { migrationCommit: { errors: unknown[] } } };

/** The code a stale proof comes back under; only a skewed clock makes it retryable. */
const staleProofRejection: CommitAnswer = {
  data: {
    migrationCommit: {
      errors: [{ message: 'stale proof', code: 'MIGRATION_INVALID_DESTINATION' }],
    },
  },
};

const pendingDepositRejection: CommitAnswer = {
  data: {
    migrationCommit: {
      errors: [
        {
          message: 'Migration is not available while an incoming deposit is pending.',
          code: 'MIGRATION_PENDING_DEPOSIT',
        },
      ],
    },
  },
};

/** A commit the test answers by hand, to keep it in flight across a remount. */
const deferredCommit = () => {
  let resolve: (answer: CommitAnswer) => void = () => undefined;
  let reject: (error: Error) => void = () => undefined;
  const promise = new Promise<CommitAnswer>((settle, fail) => {
    resolve = settle;
    reject = fail;
  });
  return { promise, resolve, reject };
};

const renderTransfer = (overrides: Partial<Parameters<typeof useMigrationTransfer>[0]> = {}) =>
  renderHook(() =>
    useMigrationTransfer({
      custodialAccountId: 'custodial-1',
      selfCustodialAccountId: 'sc-account-1',
      expectedReceiveSats: 21000,
      skip: false,
      isDepositChecked: false,
      ...overrides,
    }),
  );

/** Run before each case, so after RNTL's auto-cleanup has unmounted the previous case's
 *  hooks, which the records reset needs. */
const resetTransferMocks = () => {
  jest.clearAllMocks();
  resetMigrationCommitRecords();
  mockStatus = MigrationStatus.InProgress;
  mockRefetchStatus = () => Promise.resolve(mockStatus);
  mockBuildTransferRequest.mockResolvedValue({
    status: MigrationSdkStatus.Ok,
    value: collectedRequest,
  });
  mockCommitMigration.mockResolvedValue({ data: { migrationCommit: { errors: [] } } });
  mockIsDeviceClockSkewed.mockReturnValue(false);
  mockCurrentProofTimestamp.mockReturnValue(1_700_000_000);
  mockReceiveConfirmation = { isReceiveConfirmed: true, isReceiveDelayed: false };
};

describe('useMigrationTransfer', () => {
  beforeEach(resetTransferMocks);

  it('commits the collected destination while the server awaits one', async () => {
    await renderTransfer();
    await flushEffects();

    expect(mockCommitMigration).toHaveBeenCalledWith({
      variables: {
        input: {
          ...collectedRequest,
          proofTimestamp: expect.any(Number),
          backupAttested: true,
          disclosureVersion: 'v1',
        },
      },
    });
  });

  /** The proof and the commit have to name the same moment, or the backend measures the
   *  freshness window against a timestamp it was never given. */
  it('signs and commits with one timestamp', async () => {
    await renderTransfer();
    await flushEffects();

    const { signChallenge } = mockBuildTransferRequest.mock.calls[0][0];
    const { proofTimestamp } = mockCommitMigration.mock.calls[0][0].variables.input;

    expect(signChallenge('03abc')).toBe(`migrate:custodial-1-03abc-${proofTimestamp}`);
  });

  /**
   * The decisive case for a relaunch mid-transfer: the commit is single-shot server-side,
   * so a flow already TRANSFERRING must only be watched. Re-committing would send a
   * second invoice the backend refuses as a state conflict.
   */
  it('only watches a transfer already under way', async () => {
    mockStatus = MigrationStatus.Transferring;
    await renderTransfer();
    await flushEffects();

    expect(mockBuildTransferRequest).not.toHaveBeenCalled();
    expect(mockCommitMigration).not.toHaveBeenCalled();
  });

  it('commits once, however often it re-renders', async () => {
    const { rerender } = await renderTransfer();
    await flushEffects();
    await rerender({});
    await rerender({});
    await flushEffects();

    expect(mockCommitMigration).toHaveBeenCalledTimes(1);
  });

  /** A per-mount ref would reset on a remount; the module guard does not, so a screen that
   *  re-mounts while the first commit is still in flight never sends a second invoice the
   *  backend would refuse as a state conflict. */
  it('commits once for an account even across a remount', async () => {
    const first = await renderTransfer();
    await flushEffects();
    await first.unmount();

    await renderTransfer();
    await flushEffects();

    expect(mockCommitMigration).toHaveBeenCalledTimes(1);
  });

  /** The failure outcome outlives a remount the way the commit guard does: a screen
   *  re-entered after support restores the reason and routes back to support, rather than
   *  blocking the re-commit and spinning with nothing to show. */
  it('restores a settled failure across a remount instead of spinning', async () => {
    mockCommitMigration.mockResolvedValue({
      data: { migrationCommit: { errors: [{ message: 'refused' }] } },
    });
    const first = await renderTransfer();
    await flushEffects();
    expect(first.result.current.failureReason).toBe(MigrationSupportReason.TransferFailed);
    await first.unmount();

    const second = await renderTransfer();
    await flushEffects();

    expect(second.result.current.failureReason).toBe(MigrationSupportReason.TransferFailed);
    expect(mockCommitMigration).toHaveBeenCalledTimes(1);
  });

  /** The owner id often resolves a tick after mount; the remembered failure is restored as
   *  soon as it does, so a late id cannot leave the re-entered screen spinning either. */
  it('restores the remembered failure once the custodial account id arrives', async () => {
    mockCommitMigration.mockResolvedValue({
      data: { migrationCommit: { errors: [{ message: 'refused' }] } },
    });
    const first = await renderTransfer();
    await flushEffects();
    await first.unmount();

    const { result, rerender } = await renderHook(
      ({ custodialAccountId }: { custodialAccountId: string | null }) =>
        useMigrationTransfer({
          custodialAccountId,
          selfCustodialAccountId: 'sc-account-1',
          expectedReceiveSats: 21000,
          skip: false,
          isDepositChecked: false,
        }),
      { initialProps: { custodialAccountId: null as string | null } },
    );
    await flushEffects();
    expect(result.current.failureReason).toBeNull();

    await rerender({ custodialAccountId: 'custodial-1' });
    await flushEffects();

    expect(result.current.failureReason).toBe(MigrationSupportReason.TransferFailed);
    expect(mockCommitMigration).toHaveBeenCalledTimes(1);
  });

  it('does not commit while the caller is skipping', async () => {
    await renderTransfer({ skip: true });
    await flushEffects();

    expect(mockCommitMigration).not.toHaveBeenCalled();
  });

  it('does not commit without a provisioned account to pay into', async () => {
    await renderTransfer({ selfCustodialAccountId: null });
    await flushEffects();

    expect(mockBuildTransferRequest).not.toHaveBeenCalled();
  });

  /** A transiently null account id must not consume the single-shot commit: the guard is
   *  in shouldCommit, so the commit still fires once the id arrives rather than being
   *  latched out forever. */
  it('commits once the custodial account id arrives, not before', async () => {
    const { rerender } = await renderHook(
      ({ custodialAccountId }: { custodialAccountId: string | null }) =>
        useMigrationTransfer({
          custodialAccountId,
          selfCustodialAccountId: 'sc-account-1',
          expectedReceiveSats: 21000,
          skip: false,
          isDepositChecked: false,
        }),
      { initialProps: { custodialAccountId: null as string | null } },
    );
    await flushEffects();
    expect(mockCommitMigration).not.toHaveBeenCalled();

    await rerender({ custodialAccountId: 'custodial-1' });
    await flushEffects();

    expect(mockCommitMigration).toHaveBeenCalledTimes(1);
  });

  /** Reading `migration` runs the server's resume routine every time, and this hook's
   *  screen stays mounted under the one it hands over to. */
  it('watches the phase while the transfer is still moving', async () => {
    await renderTransfer();
    await flushEffects();

    expect(mockUseMigrationStatus).toHaveBeenLastCalledWith({
      skip: false,
      pollInterval: 2000,
    });
  });

  /** pollInterval 0, not undefined: Apollo drops an undefined option in its merge and
   *  keeps polling, where 0 clears the timer. */
  it('stops watching once the phase settles', async () => {
    mockStatus = MigrationStatus.Completed;
    await renderTransfer();
    await flushEffects();

    expect(mockUseMigrationStatus).toHaveBeenLastCalledWith({
      skip: false,
      pollInterval: 0,
    });
  });

  it('stops watching a transfer the server failed', async () => {
    mockStatus = MigrationStatus.Failed;
    await renderTransfer();
    await flushEffects();

    expect(mockUseMigrationStatus).toHaveBeenLastCalledWith({
      skip: false,
      pollInterval: 0,
    });
  });

  /** A client-side failure hands the user to support; the poll must stop too, or a later
   *  COMPLETED would swap the session out from under that screen. */
  it('stops watching once a client-side failure is recorded', async () => {
    mockBuildTransferRequest.mockResolvedValue({
      status: MigrationSdkStatus.Failed,
      error: new Error('signer unavailable'),
    });
    await renderTransfer();
    await flushEffects();

    expect(mockUseMigrationStatus).toHaveBeenLastCalledWith({
      skip: false,
      pollInterval: 0,
    });
  });

  /** The poll is silenced entirely while the caller is skipping, not just throttled. */
  it('does not watch the phase while the caller is skipping', async () => {
    await renderTransfer({ skip: true });
    await flushEffects();

    expect(mockUseMigrationStatus).toHaveBeenLastCalledWith(
      expect.objectContaining({ skip: true }),
    );
  });

  /** A COMPLETED that arrives after a failure must not report the transfer as done, or
   *  the screen swaps the session while the user sits on the support screen. */
  it('does not report done once a failure has handed over to support', async () => {
    mockStatus = MigrationStatus.InProgress;
    mockCommitMigration.mockResolvedValue({
      data: { migrationCommit: { errors: [{ message: 'refused' }] } },
    });
    const { result, rerender } = await renderTransfer();
    await flushEffects();
    expect(result.current.failureReason).toBe(MigrationSupportReason.TransferFailed);

    /** The server nonetheless reaches COMPLETED and a stray poll observes it. */
    mockStatus = MigrationStatus.Completed;
    await rerender({});
    await flushEffects();

    expect(result.current.isTransferred).toBe(false);
    expect(result.current.failureReason).toBe(MigrationSupportReason.TransferFailed);
  });

  it('reports the transfer done once the server says so', async () => {
    mockStatus = MigrationStatus.Completed;
    const { result } = await renderTransfer();
    await flushEffects();

    expect(result.current.isTransferred).toBe(true);
    expect(result.current.failureReason).toBeNull();
  });

  /** The fix for #4102: COMPLETED is the sender's word only. Until the receive into the
   *  new wallet is confirmed, the swap must not fire — the funds are still in transit. */
  it('holds the swap while the receive is unconfirmed', async () => {
    mockStatus = MigrationStatus.Completed;
    mockReceiveConfirmation = { isReceiveConfirmed: false, isReceiveDelayed: false };
    const { result } = await renderTransfer();
    await flushEffects();

    expect(result.current.isTransferred).toBe(false);
    expect(result.current.failureReason).toBeNull();
  });

  it('reports done once the receive confirms after the server completed', async () => {
    mockStatus = MigrationStatus.Completed;
    mockReceiveConfirmation = { isReceiveConfirmed: false, isReceiveDelayed: false };
    const { result, rerender } = await renderTransfer();
    await flushEffects();
    expect(result.current.isTransferred).toBe(false);

    mockReceiveConfirmation = { isReceiveConfirmed: true, isReceiveDelayed: false };
    await rerender({});
    await flushEffects();

    expect(result.current.isTransferred).toBe(true);
  });

  /** The screen hands this to the completion, which spends it on the one irreversible
   *  step: a gate opened by the notice window must not delete the custodial account. */
  it('passes the proven receive through untouched, apart from the swap', async () => {
    mockStatus = MigrationStatus.Completed;
    mockReceiveConfirmation = {
      isReceiveConfirmed: true,
      isReceiveProven: false,
      isReceiveDelayed: false,
    };
    const { result } = await renderTransfer();
    await flushEffects();

    expect(result.current.isTransferred).toBe(true);
    expect(result.current.isReceiveProven).toBe(false);
  });

  /** The phase can no longer change once the server settled COMPLETED, so the status
   *  poll stops even while the receive gate is still waiting on the wallet. */
  it('stops watching the phase while the receive gate waits', async () => {
    mockStatus = MigrationStatus.Completed;
    mockReceiveConfirmation = { isReceiveConfirmed: false, isReceiveDelayed: false };
    await renderTransfer();
    await flushEffects();

    expect(mockUseMigrationStatus).toHaveBeenLastCalledWith({
      skip: false,
      pollInterval: 0,
    });
  });

  /** Each look at the wallet opens a whole SDK connection, so the gate stays off until
   *  the server has actually paid the drain out. */
  it('keeps the receive gate off until the server completes', async () => {
    mockStatus = MigrationStatus.Transferring;
    await renderTransfer({ expectedReceiveSats: 21000 });
    await flushEffects();

    expect(mockUseReceiveConfirmation).toHaveBeenLastCalledWith({
      selfCustodialAccountId: 'sc-account-1',
      expectedReceiveSats: 21000,
      skip: true,
    });

    mockStatus = MigrationStatus.Completed;
    await renderTransfer({ expectedReceiveSats: 21000 });
    await flushEffects();

    expect(mockUseReceiveConfirmation).toHaveBeenLastCalledWith({
      selfCustodialAccountId: 'sc-account-1',
      expectedReceiveSats: 21000,
      skip: false,
    });
  });

  /** A failure already handed the user to support; the gate must not keep polling the
   *  wallet for a swap that is never allowed to happen. */
  it('keeps the receive gate off once a failure has handed over', async () => {
    mockStatus = MigrationStatus.InProgress;
    mockCommitMigration.mockResolvedValue({
      data: { migrationCommit: { errors: [{ message: 'refused' }] } },
    });
    const { rerender } = await renderTransfer();
    await flushEffects();

    mockStatus = MigrationStatus.Completed;
    await rerender({});
    await flushEffects();

    expect(mockUseReceiveConfirmation).toHaveBeenLastCalledWith(
      expect.objectContaining({ skip: true }),
    );
  });

  it('passes the delayed notice through for the screen to show', async () => {
    mockStatus = MigrationStatus.Completed;
    mockReceiveConfirmation = { isReceiveConfirmed: false, isReceiveDelayed: true };
    const { result } = await renderTransfer();
    await flushEffects();

    expect(result.current.isReceiveDelayed).toBe(true);
  });

  /** FAILED has no client-side way back: the phase machine only leaves it when a late
   *  payment settles server-side, so a retry would loop on a refusal. */
  it('hands a server-side failure to support', async () => {
    mockStatus = MigrationStatus.Failed;
    const { result } = await renderTransfer();
    await flushEffects();

    expect(result.current.failureReason).toBe(MigrationSupportReason.TransferFailed);
    expect(result.current.isTransferred).toBe(false);
  });

  it('names the missing wallet when the device has no mnemonic for it', async () => {
    mockBuildTransferRequest.mockResolvedValue({
      status: MigrationSdkStatus.NoMnemonic,
    });
    const { result } = await renderTransfer();
    await flushEffects();

    expect(result.current.failureReason).toBe(MigrationSupportReason.SelfCustodialAccountMissing);
    expect(mockCommitMigration).not.toHaveBeenCalled();
  });

  it('hands a wallet that would not produce a destination to support', async () => {
    mockBuildTransferRequest.mockResolvedValue({
      status: MigrationSdkStatus.Failed,
      error: new Error('signer unavailable'),
    });
    const { result } = await renderTransfer();
    await flushEffects();

    expect(result.current.failureReason).toBe(MigrationSupportReason.TransferFailed);
    expect(mockCommitMigration).not.toHaveBeenCalled();
    expect(mockReportError).toHaveBeenCalledWith(
      'Migration transfer',
      expect.objectContaining({ message: 'signer unavailable' }),
    );
  });

  /** A dropped connection while collecting the destination is retryable, not settled: it
   *  pauses on the shared retry rather than handing the user to support. */
  it('pauses on the shared retry when the destination connect drops', async () => {
    mockBuildTransferRequest.mockResolvedValue({
      status: MigrationSdkStatus.ConnectionError,
      error: new Error('connection reset'),
    });
    const { result } = await renderTransfer();
    await flushEffects();

    expect(result.current.hasConnectionIssue).toBe(true);
    expect(result.current.failureReason).toBeNull();
    expect(mockCommitMigration).not.toHaveBeenCalled();
    expect(mockReportError).not.toHaveBeenCalled();
  });

  it('recommits after a destination connect error once the user retries', async () => {
    mockBuildTransferRequest
      .mockResolvedValueOnce({
        status: MigrationSdkStatus.ConnectionError,
        error: new Error('connection reset'),
      })
      .mockResolvedValue({ status: MigrationSdkStatus.Ok, value: collectedRequest });
    const { result } = await renderTransfer();
    await flushEffects();
    expect(result.current.hasConnectionIssue).toBe(true);

    await act(async () => {
      await result.current.retry();
    });
    await flushEffects();

    expect(mockCommitMigration).toHaveBeenCalledTimes(1);
    expect(result.current.hasConnectionIssue).toBe(false);
  });

  it('hands a commit the server refused to support', async () => {
    mockCommitMigration.mockResolvedValue({
      data: { migrationCommit: { errors: [{ message: 'invoice is expired' }] } },
    });
    const { result } = await renderTransfer();
    await flushEffects();

    expect(result.current.failureReason).toBe(MigrationSupportReason.TransferFailed);
    expect(mockReportError).toHaveBeenCalledWith(
      'Migration transfer',
      expect.objectContaining({ message: 'invoice is expired' }),
    );
  });

  /** A throw the server actually answered (no networkError on it) is a real failure, not a
   *  dropped connection, so it hands over to support rather than offering a retry. */
  it('hands a commit that failed for a non-network reason to support', async () => {
    mockCommitMigration.mockRejectedValue(new Error('boom'));
    const { result } = await renderTransfer();
    await flushEffects();

    expect(result.current.failureReason).toBe(MigrationSupportReason.TransferFailed);
    expect(result.current.hasConnectionIssue).toBe(false);
  });

  /** A commit lost to the network is the one throw that is not a settled failure: it may
   *  still have landed, so it offers the shared retry and support never hears about it,
   *  exactly as the start and ln-address steps already do. */
  it('offers a retry instead of support when the commit is lost to the network', async () => {
    mockCommitMigration.mockRejectedValue(networkError());
    const { result } = await renderTransfer();
    await flushEffects();

    expect(result.current.hasConnectionIssue).toBe(true);
    expect(result.current.failureReason).toBeNull();
    expect(mockReportError).not.toHaveBeenCalled();
  });

  it('recommits on retry once the connection is back', async () => {
    mockCommitMigration.mockRejectedValueOnce(networkError());
    const { result } = await renderTransfer();
    await flushEffects();
    expect(result.current.hasConnectionIssue).toBe(true);

    await act(async () => {
      await result.current.retry();
    });
    await flushEffects();

    expect(mockCommitMigration).toHaveBeenCalledTimes(2);
    expect(result.current.hasConnectionIssue).toBe(false);
    expect(result.current.failureReason).toBeNull();
  });

  /** The property that lets a lost connection retry safely: if the commit actually landed
   *  (the drop hit the response), the phase advances to TRANSFERRING, the notice clears,
   *  and the retry only watches it, never sending a second invoice the backend refuses. */
  it('does not recommit once the phase has advanced past the commit', async () => {
    mockCommitMigration.mockRejectedValue(networkError());
    const { result, rerender } = await renderTransfer();
    await flushEffects();
    expect(result.current.hasConnectionIssue).toBe(true);

    mockStatus = MigrationStatus.Transferring;
    await rerender({});
    await flushEffects();
    expect(result.current.hasConnectionIssue).toBe(false);

    await act(async () => {
      await result.current.retry();
    });
    await flushEffects();

    expect(mockCommitMigration).toHaveBeenCalledTimes(1);
  });

  /** A commit lost to the network may have landed: if the phase has since advanced, a retry
   *  must watch it, not send a second invoice the backend refuses as a state conflict while
   *  the real transfer completes underneath. */
  it('watches instead of recommitting when a retry finds the phase already advanced', async () => {
    mockCommitMigration.mockRejectedValue(networkError());
    const { result } = await renderTransfer();
    await flushEffects();
    expect(result.current.hasConnectionIssue).toBe(true);

    /** The first commit actually landed; the pre-recommit refetch now sees TRANSFERRING. */
    mockStatus = MigrationStatus.Transferring;
    await act(async () => {
      await result.current.retry();
    });

    expect(mockCommitMigration).toHaveBeenCalledTimes(1);
    expect(result.current.hasConnectionIssue).toBe(false);
    expect(result.current.failureReason).toBeNull();
  });

  /** If the phase read fails too (still offline), the retry must not recommit blind — that
   *  second invoice is what the re-read exists to avoid — and it must not throw. */
  it('keeps the retry without recommitting when the pre-recommit refetch fails', async () => {
    mockCommitMigration.mockRejectedValue(networkError());
    const { result } = await renderTransfer();
    await flushEffects();
    expect(result.current.hasConnectionIssue).toBe(true);

    mockRefetchStatus = () => Promise.reject(new Error('still offline'));
    await act(async () => {
      await result.current.retry();
    });

    expect(mockCommitMigration).toHaveBeenCalledTimes(1);
    expect(result.current.hasConnectionIssue).toBe(true);
  });

  /** A double-tap must not run two retries: the second would clear the commit guard while
   *  the first is mid-flight and let a second invoice fire. */
  it('ignores a concurrent retry while the first is still in flight', async () => {
    mockCommitMigration.mockRejectedValue(networkError());
    const { result } = await renderTransfer();
    await flushEffects();
    expect(result.current.hasConnectionIssue).toBe(true);

    let refetchCount = 0;
    mockStatus = MigrationStatus.InProgress;
    mockRefetchStatus = () => {
      refetchCount += 1;
      return Promise.resolve(mockStatus);
    };

    await act(async () => {
      await Promise.all([result.current.retry(), result.current.retry()]);
    });

    expect(refetchCount).toBe(1);
  });

  it('survives a commit payload with no errors array', async () => {
    mockCommitMigration.mockResolvedValue({ data: undefined });
    const { result } = await renderTransfer();
    await flushEffects();

    expect(result.current.failureReason).toBeNull();
  });

  it('does not commit again after a failure', async () => {
    mockCommitMigration.mockResolvedValue({
      data: { migrationCommit: { errors: [{ message: 'refused' }] } },
    });
    const { rerender } = await renderTransfer();
    await flushEffects();
    await rerender({});
    await flushEffects();

    expect(mockCommitMigration).toHaveBeenCalledTimes(1);
  });

  /** A proof the backend rejects because the device clock sits outside its freshness
   *  window is the user's to fix — flagged by that collapsed code AND a measurably skewed
   *  clock — so it earns a retry rather than reporting an error and handing over to
   *  support. */
  it('flags a clock skew instead of handing a stale proof to support', async () => {
    mockIsDeviceClockSkewed.mockReturnValue(true);
    mockCommitMigration.mockResolvedValue({
      data: {
        migrationCommit: {
          errors: [{ message: 'invalid destination', code: 'MIGRATION_INVALID_DESTINATION' }],
        },
      },
    });
    const { result } = await renderTransfer();
    await flushEffects();

    expect(result.current.isClockOutOfSync).toBe(true);
    expect(result.current.failureReason).toBeNull();
    expect(mockReportError).not.toHaveBeenCalled();
  });

  /** The device heuristic must not hijack an unrelated failure: a rejection under a
   *  different code is a genuine problem for support even on a skewed clock. */
  it('hands a non-proof rejection to support even when the clock is skewed', async () => {
    mockIsDeviceClockSkewed.mockReturnValue(true);
    mockCommitMigration.mockResolvedValue({
      data: {
        migrationCommit: {
          errors: [{ message: 'state conflict', code: 'MIGRATION_STATE_CONFLICT' }],
        },
      },
    });
    const { result } = await renderTransfer();
    await flushEffects();

    expect(result.current.isClockOutOfSync).toBe(false);
    expect(result.current.failureReason).toBe(MigrationSupportReason.TransferFailed);
  });

  /** The same collapsed code with a healthy clock is a genuinely invalid destination, not
   *  a stale proof, so it belongs with support. */
  it('hands a genuine invalid destination to support when the clock is healthy', async () => {
    mockIsDeviceClockSkewed.mockReturnValue(false);
    mockCommitMigration.mockResolvedValue({
      data: {
        migrationCommit: {
          errors: [{ message: 'bad invoice', code: 'MIGRATION_INVALID_DESTINATION' }],
        },
      },
    });
    const { result } = await renderTransfer();
    await flushEffects();

    expect(result.current.isClockOutOfSync).toBe(false);
    expect(result.current.failureReason).toBe(MigrationSupportReason.TransferFailed);
  });

  /** Out of sync there is nothing to poll for until the retry fires a fresh commit, so the
   *  phase read is paused rather than re-running the server's resume routine every 2s. */
  it('pauses the phase poll while the clock is out of sync', async () => {
    mockIsDeviceClockSkewed.mockReturnValue(true);
    mockCommitMigration.mockResolvedValue({
      data: {
        migrationCommit: {
          errors: [{ message: 'stale', code: 'MIGRATION_INVALID_DESTINATION' }],
        },
      },
    });
    await renderTransfer();
    await flushEffects();

    expect(mockUseMigrationStatus).toHaveBeenLastCalledWith({
      skip: false,
      pollInterval: 0,
    });
  });

  /** The retry screen and the support handover are mutually exclusive: a server failure
   *  landing while out of sync must not also route to support behind the retry. */
  it('suppresses the support handover while the clock is out of sync', async () => {
    mockIsDeviceClockSkewed.mockReturnValue(true);
    mockCommitMigration.mockResolvedValue({
      data: {
        migrationCommit: {
          errors: [{ message: 'stale', code: 'MIGRATION_INVALID_DESTINATION' }],
        },
      },
    });
    const { result, rerender } = await renderTransfer();
    await flushEffects();
    expect(result.current.isClockOutOfSync).toBe(true);

    mockStatus = MigrationStatus.Failed;
    await rerender({});
    await flushEffects();

    expect(result.current.isClockOutOfSync).toBe(true);
    expect(result.current.failureReason).toBeNull();
  });

  it('commits again with a fresh timestamp once the user retries', async () => {
    mockCurrentProofTimestamp.mockReturnValueOnce(1_700_000_000).mockReturnValueOnce(1_700_000_060);
    mockIsDeviceClockSkewed.mockReturnValue(true);
    mockCommitMigration.mockResolvedValue({
      data: {
        migrationCommit: {
          errors: [{ message: 'stale', code: 'MIGRATION_INVALID_DESTINATION' }],
        },
      },
    });
    const { result } = await renderTransfer();
    await flushEffects();
    expect(result.current.isClockOutOfSync).toBe(true);

    mockIsDeviceClockSkewed.mockReturnValue(false);
    mockCommitMigration.mockResolvedValue({ data: { migrationCommit: { errors: [] } } });
    await act(async () => {
      await result.current.retry();
    });
    await flushEffects();

    const firstTimestamp = mockCommitMigration.mock.calls[0][0].variables.input.proofTimestamp;
    const secondTimestamp = mockCommitMigration.mock.calls[1][0].variables.input.proofTimestamp;
    expect(firstTimestamp).toBe(1_700_000_000);
    expect(secondTimestamp).toBe(1_700_000_060);
    expect(result.current.isClockOutOfSync).toBe(false);
  });

  it('retries without a spurious commit when there is no custodial account id', async () => {
    const { result } = await renderTransfer({ custodialAccountId: null });
    await flushEffects();

    await act(async () => {
      await result.current.retry();
    });

    expect(mockCommitMigration).not.toHaveBeenCalled();
  });
});

describe('useMigrationTransfer, across a remount mid-commit', () => {
  beforeEach(resetTransferMocks);

  /** Mounts a screen that sends a commit left in flight, swaps it for a replacement that
   *  holds back from a second one, and hands back the in-flight commit to settle. */
  const replaceMidCommit = async () => {
    const inFlight = deferredCommit();
    mockCommitMigration.mockReturnValueOnce(inFlight.promise);
    const first = await renderTransfer();
    await flushEffects();
    await first.unmount();
    const replacement = await renderTransfer();
    await flushEffects();
    return { inFlight, replacement };
  };

  it('hands a lost connection to a screen that replaced the one in flight', async () => {
    const inFlight = deferredCommit();
    mockCommitMigration.mockReturnValueOnce(inFlight.promise);
    const first = await renderTransfer();
    await flushEffects();
    await first.unmount();
    const replacement = await await renderTransfer();
    await flushEffects();

    await act(async () => {
      inFlight.reject(networkError());
    });
    await flushEffects();
    expect(replacement.result.current.hasConnectionIssue).toBe(true);

    await act(async () => {
      await replacement.result.current.retry();
    });
    await flushEffects();

    expect(mockCommitMigration).toHaveBeenCalledTimes(2);
    expect(replacement.result.current.hasConnectionIssue).toBe(false);
  });

  it('hands a stale proof to a screen that replaced the one in flight', async () => {
    mockIsDeviceClockSkewed.mockReturnValue(true);
    const { inFlight, replacement } = await replaceMidCommit();

    await act(async () => {
      inFlight.resolve(staleProofRejection);
    });
    await flushEffects();
    expect(replacement.result.current.isClockOutOfSync).toBe(true);
    expect(mockCommitMigration).toHaveBeenCalledTimes(1);

    mockIsDeviceClockSkewed.mockReturnValue(false);
    await act(async () => {
      await replacement.result.current.retry();
    });
    await flushEffects();

    expect(mockCommitMigration).toHaveBeenCalledTimes(2);
    expect(replacement.result.current.isClockOutOfSync).toBe(false);
  });

  /** A replacement starts without its account id, which comes from an uncached owner read
   *  and the checkpoint. A commit that settles in that window still reaches it once the id
   *  resolves, or it would hold back from a second commit with no retry to offer. */
  describe("while the replacement's account id is still loading", () => {
    const replaceWhileOwnerLoads = async () => {
      const inFlight = deferredCommit();
      mockCommitMigration.mockReturnValueOnce(inFlight.promise);
      const first = await renderTransfer();
      await flushEffects();
      await first.unmount();
      const replacement = await await renderHook(
        ({ custodialAccountId }: { custodialAccountId: string | null }) =>
          useMigrationTransfer({
            custodialAccountId,
            selfCustodialAccountId: 'sc-account-1',
            expectedReceiveSats: 21000,
            skip: false,
            isDepositChecked: false,
          }),
        { initialProps: { custodialAccountId: null as string | null } },
      );
      await flushEffects();
      const resolveOwner = async () => {
        await replacement.rerender({ custodialAccountId: 'custodial-1' });
        await flushEffects();
      };
      return { inFlight, replacement, resolveOwner };
    };

    it('offers the retry for a commit lost to the network, which re-reads the phase', async () => {
      const { inFlight, replacement, resolveOwner } = await replaceWhileOwnerLoads();
      await act(async () => {
        inFlight.reject(networkError());
      });
      await flushEffects();

      await resolveOwner();
      expect(replacement.result.current.hasConnectionIssue).toBe(true);
      expect(mockCommitMigration).toHaveBeenCalledTimes(1);

      let refetchCount = 0;
      mockRefetchStatus = () => {
        refetchCount += 1;
        return Promise.resolve(mockStatus);
      };
      await act(async () => {
        await replacement.result.current.retry();
      });
      await flushEffects();

      expect(refetchCount).toBe(1);
      expect(mockCommitMigration).toHaveBeenCalledTimes(2);
      expect(replacement.result.current.hasConnectionIssue).toBe(false);
    });

    it('watches instead of recommitting when the lost commit had landed', async () => {
      const { inFlight, replacement, resolveOwner } = await replaceWhileOwnerLoads();
      await act(async () => {
        inFlight.reject(networkError());
      });
      await flushEffects();
      await resolveOwner();
      expect(replacement.result.current.hasConnectionIssue).toBe(true);

      mockStatus = MigrationStatus.Transferring;
      await act(async () => {
        await replacement.result.current.retry();
      });
      await flushEffects();

      expect(mockCommitMigration).toHaveBeenCalledTimes(1);
      expect(replacement.result.current.hasConnectionIssue).toBe(false);
    });

    it('offers the retry for a stale proof and commits again from it', async () => {
      mockIsDeviceClockSkewed.mockReturnValue(true);
      const { inFlight, replacement, resolveOwner } = await replaceWhileOwnerLoads();
      await act(async () => {
        inFlight.resolve(staleProofRejection);
      });
      await flushEffects();

      await resolveOwner();
      expect(replacement.result.current.isClockOutOfSync).toBe(true);
      expect(mockCommitMigration).toHaveBeenCalledTimes(1);

      mockIsDeviceClockSkewed.mockReturnValue(false);
      await act(async () => {
        await replacement.result.current.retry();
      });
      await flushEffects();

      expect(mockCommitMigration).toHaveBeenCalledTimes(2);
      expect(replacement.result.current.isClockOutOfSync).toBe(false);
    });

    it('shows a pending deposit refusal and commits again from its retry', async () => {
      const { inFlight, replacement, resolveOwner } = await replaceWhileOwnerLoads();
      await act(async () => {
        inFlight.resolve(pendingDepositRejection);
      });
      await flushEffects();

      await resolveOwner();
      expect(replacement.result.current.isDepositPending).toBe(true);
      expect(mockCommitMigration).toHaveBeenCalledTimes(1);

      await act(async () => {
        await replacement.result.current.retry();
      });
      await flushEffects();

      expect(mockCommitMigration).toHaveBeenCalledTimes(2);
      expect(replacement.result.current.isDepositPending).toBe(false);
    });
  });

  /** The outcome stays with the account until it is retried, not with the screen it
   *  reached first, so a later screen still has the retry when that one is gone too. */
  it('keeps a lost connection for a screen mounted after the one that saw it', async () => {
    const { inFlight, replacement } = await replaceMidCommit();
    await act(async () => {
      inFlight.reject(networkError());
    });
    await flushEffects();
    expect(replacement.result.current.hasConnectionIssue).toBe(true);
    await replacement.unmount();

    const later = await renderTransfer();
    await flushEffects();
    expect(later.result.current.hasConnectionIssue).toBe(true);

    await act(async () => {
      await later.result.current.retry();
    });
    await flushEffects();

    expect(mockCommitMigration).toHaveBeenCalledTimes(2);
  });

  /** Only a recoverable outcome is the retry's to clear: one pressed while the commit is
   *  still out must not open the way for a second invoice. */
  it('does not commit again on a retry while the commit is still in flight', async () => {
    const { inFlight, replacement } = await replaceMidCommit();

    await act(async () => {
      await replacement.result.current.retry();
    });
    await flushEffects();
    await replacement.unmount();
    await renderTransfer();
    await flushEffects();
    expect(mockCommitMigration).toHaveBeenCalledTimes(1);

    await act(async () => {
      inFlight.resolve({ data: { migrationCommit: { errors: [] } } });
    });
    await flushEffects();

    expect(mockCommitMigration).toHaveBeenCalledTimes(1);
  });

  /** Two screens can be mounted for the account at once: a retry whose phase read answers
   *  after the other one already sent the next commit leaves that commit's record alone. */
  it("leaves the commit another screen's retry sent while its own read the phase", async () => {
    mockCommitMigration.mockRejectedValueOnce(networkError());
    const first = await renderTransfer();
    const second = await renderTransfer();
    await flushEffects();
    expect(second.result.current.hasConnectionIssue).toBe(true);

    const phaseReads: (() => void)[] = [];
    mockRefetchStatus = () =>
      new Promise((resolve) => {
        phaseReads.push(() => resolve(MigrationStatus.InProgress));
      });
    mockCommitMigration.mockReturnValueOnce(deferredCommit().promise);
    let firstRetry = Promise.resolve();
    let secondRetry = Promise.resolve();
    await act(async () => {
      firstRetry = first.result.current.retry();
      secondRetry = second.result.current.retry();
    });

    await act(async () => {
      phaseReads[0]();
      await firstRetry;
    });
    await flushEffects();
    expect(mockCommitMigration).toHaveBeenCalledTimes(2);

    await act(async () => {
      phaseReads[1]();
      await secondRetry;
    });
    await flushEffects();
    await renderTransfer();
    await flushEffects();

    expect(mockCommitMigration).toHaveBeenCalledTimes(2);
  });

  it('keeps a failure on a retry, for a screen mounted afterwards too', async () => {
    mockCommitMigration.mockResolvedValueOnce({
      data: { migrationCommit: { errors: [{ message: 'refused' }] } },
    });
    const first = await renderTransfer();
    await flushEffects();

    await act(async () => {
      await first.result.current.retry();
    });
    await first.unmount();
    const later = await renderTransfer();
    await flushEffects();

    expect(later.result.current.failureReason).toBe(MigrationSupportReason.TransferFailed);
    expect(mockCommitMigration).toHaveBeenCalledTimes(1);
  });

  it('leaves a screen for another account alone', async () => {
    mockCommitMigration.mockResolvedValueOnce({
      data: { migrationCommit: { errors: [{ message: 'refused' }] } },
    });
    const other = await renderTransfer({ custodialAccountId: 'custodial-2', skip: true });
    await renderTransfer();
    await flushEffects();

    expect(other.result.current.failureReason).toBeNull();
  });

  /** The same order as a remount mid-commit with a refusal: the failure reaches the screen
   *  that replaced the one in flight instead of leaving it waiting on the commit. */
  it('hands a failure to a screen that replaced the one in flight', async () => {
    const { inFlight, replacement } = await replaceMidCommit();

    await act(async () => {
      inFlight.resolve({
        data: { migrationCommit: { errors: [{ message: 'refused' }] } },
      });
    });
    await flushEffects();

    expect(replacement.result.current.failureReason).toBe(MigrationSupportReason.TransferFailed);
    expect(mockCommitMigration).toHaveBeenCalledTimes(1);
  });
});

describe('useMigrationTransfer, with a deposit still confirming', () => {
  beforeEach(resetTransferMocks);

  it('pauses on the retry instead of handing the user to support', async () => {
    mockCommitMigration.mockResolvedValue(pendingDepositRejection);

    const { result } = await renderTransfer();
    await flushEffects();

    expect(result.current.isDepositPending).toBe(true);
    expect(result.current.failureReason).toBeNull();
    expect(mockReportError).not.toHaveBeenCalled();
  });

  it('pauses the phase poll while the deposit is pending', async () => {
    mockCommitMigration.mockResolvedValue(pendingDepositRejection);

    await renderTransfer();
    await flushEffects();

    expect(mockUseMigrationStatus).toHaveBeenLastCalledWith({
      skip: false,
      pollInterval: 0,
    });
  });

  it('suppresses a server failure behind the retry while the deposit is pending', async () => {
    mockCommitMigration.mockResolvedValue(pendingDepositRejection);
    const { result, rerender } = await renderTransfer();
    await flushEffects();

    mockStatus = MigrationStatus.Failed;
    await rerender({});
    await flushEffects();

    expect(result.current.isDepositPending).toBe(true);
    expect(result.current.failureReason).toBeNull();
  });

  /** Approve checks the deposits right before it opens the screen and says so, so a
   *  screen it opened after the refusal commits instead of showing it. */
  it('commits again from a screen Approve opened after the refusal', async () => {
    mockCommitMigration.mockResolvedValueOnce(pendingDepositRejection);
    const first = await renderTransfer();
    await flushEffects();
    expect(first.result.current.isDepositPending).toBe(true);
    await first.unmount();

    const second = await renderTransfer({ isDepositChecked: true });
    await flushEffects();

    expect(mockCommitMigration).toHaveBeenCalledTimes(2);
    expect(second.result.current.isDepositPending).toBe(false);
  });

  /** Approve's check only speaks for refusals from before it: a deposit sent since is
   *  refused on this screen's own commit, and that refusal is the screen's to show. */
  it('shows the refusal of its own commit on a screen Approve opened', async () => {
    mockCommitMigration.mockResolvedValueOnce(pendingDepositRejection);

    const { result } = await renderTransfer({ isDepositChecked: true });
    await flushEffects();

    expect(mockCommitMigration).toHaveBeenCalledTimes(1);
    expect(result.current.isDepositPending).toBe(true);
  });

  /** Any other way in has not checked the deposits since the refusal, so the refusal
   *  stands and the screen sends the user back to approve rather than commit over it. */
  it("keeps the refusal for a screen opened after it without Approve's check", async () => {
    mockCommitMigration.mockResolvedValueOnce(pendingDepositRejection);
    const first = await renderTransfer();
    await flushEffects();
    await first.unmount();

    const second = await renderTransfer();
    await flushEffects();

    expect(mockCommitMigration).toHaveBeenCalledTimes(1);
    expect(second.result.current.isDepositPending).toBe(true);
  });

  it('takes the pause off the screen that showed it once a later one commits', async () => {
    mockCommitMigration.mockResolvedValueOnce(pendingDepositRejection);
    const first = await renderTransfer();
    await flushEffects();
    expect(first.result.current.isDepositPending).toBe(true);

    const later = await renderTransfer({ isDepositChecked: true });
    await flushEffects();

    expect(mockCommitMigration).toHaveBeenCalledTimes(2);
    expect(later.result.current.isDepositPending).toBe(false);
    expect(first.result.current.isDepositPending).toBe(false);
  });

  /** The order a remount mid-commit takes: the screen that sent the commit is gone when
   *  the refusal arrives, and the one that replaced it held back from a second commit, so
   *  the refusal has to reach it or it waits on the commit forever. */
  it('hands the refusal to a screen that replaced the one in flight', async () => {
    const inFlight = deferredCommit();
    mockCommitMigration.mockReturnValueOnce(inFlight.promise);
    const first = await renderTransfer();
    await flushEffects();
    await first.unmount();

    const replacement = await renderTransfer();
    await flushEffects();
    expect(mockCommitMigration).toHaveBeenCalledTimes(1);

    await act(async () => {
      inFlight.resolve(pendingDepositRejection);
    });
    await flushEffects();
    expect(replacement.result.current.isDepositPending).toBe(true);
    expect(mockCommitMigration).toHaveBeenCalledTimes(1);

    await act(async () => {
      await replacement.result.current.retry();
    });
    await flushEffects();

    expect(mockCommitMigration).toHaveBeenCalledTimes(2);
    expect(replacement.result.current.isDepositPending).toBe(false);
  });

  it('commits again once the user retries, and clears the pending deposit', async () => {
    mockCommitMigration.mockResolvedValueOnce(pendingDepositRejection);
    const { result } = await renderTransfer();
    await flushEffects();
    expect(result.current.isDepositPending).toBe(true);

    await act(async () => {
      await result.current.retry();
    });
    await flushEffects();

    expect(mockCommitMigration).toHaveBeenCalledTimes(2);
    expect(result.current.isDepositPending).toBe(false);
    expect(result.current.failureReason).toBeNull();
  });
});
