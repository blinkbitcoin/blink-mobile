import { MigrationLnAddressTransferStatus } from '@app/graphql/generated';
import {
  LN_ADDRESS_TRANSFER_TIMEOUT_MS,
  useMigrationLnAddressTransfer,
} from '@app/screens/account-migration/hooks/use-migration-ln-address-transfer';
import { MigrationSdkStatus } from '@app/self-custodial/migration-transfer-request';
import { MigrationLnAddressOutcome } from '@app/types/migration';
import { act, renderHook } from '@testing-library/react-native';
import { networkFailure } from '../../../../__tests__/helpers/apollo-errors';
import { flushEffects } from '../../../../__tests__/helpers/flush-effects';

const mockBuildProof = jest.fn();
const mockTransfer = jest.fn();
const mockReportError = jest.fn();
const mockCurrentProofTimestamp = jest.fn();

jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useMigrationLnAddressTransferMutation: () => [mockTransfer],
}));

jest.mock('@app/self-custodial/hooks/use-spark-network', () => ({
  useSparkNetwork: () => 'regtest',
}));

jest.mock('@app/config/feature-flags-context', () => ({
  ...jest.requireActual('@app/config/feature-flags-context'),
  useRemoteConfig: () => ({ selfCustodialDepositClaimLeewayVbyte: 1 }),
}));

jest.mock('@app/self-custodial/migration-transfer-request', () => ({
  ...jest.requireActual('@app/self-custodial/migration-transfer-request'),
  buildMigrationLnAddressProof: (args: unknown) => mockBuildProof(args),
}));

jest.mock('@app/utils/error-logging', () => ({
  ...jest.requireActual('@app/utils/error-logging'),
  reportError: (operation: string, err: unknown) => mockReportError(operation, err),
}));

jest.mock('@app/screens/account-migration/utils/migration-proof', () => ({
  ...jest.requireActual('@app/screens/account-migration/utils/migration-proof'),
  currentProofTimestamp: () => mockCurrentProofTimestamp(),
}));

const okProof = {
  status: MigrationSdkStatus.Ok,
  value: { sparkPubkey: '03abc', proofSignature: 'deadbeef' },
};

const payload = (
  results: { identifier: string; status: MigrationLnAddressTransferStatus }[],
  errors: { message: string }[] = [],
) => ({ data: { migrationLnAddressTransfer: { errors, results } } });

const networkError = () => networkFailure('offline');

const renderTransfer = async (
  overrides: Partial<Parameters<typeof useMigrationLnAddressTransfer>[0]> = {},
) =>
  renderHook(() =>
    useMigrationLnAddressTransfer({
      custodialAccountId: 'owner-1',
      selfCustodialAccountId: 'sc-1',
      skip: false,
      ...overrides,
    }),
  );

describe('useMigrationLnAddressTransfer', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockBuildProof.mockResolvedValue(okProof);
    mockTransfer.mockResolvedValue(
      payload([{ identifier: 'user', status: MigrationLnAddressTransferStatus.Transferred }]),
    );
    mockCurrentProofTimestamp.mockReturnValue(1_700_000_000);
  });

  it('signs the proof and calls the mutation with it', async () => {
    await renderTransfer();
    await flushEffects();

    expect(mockTransfer).toHaveBeenCalledWith({
      variables: {
        input: {
          proofSignature: 'deadbeef',
          proofTimestamp: expect.any(Number),
          sparkPubkey: '03abc',
        },
      },
    });
  });

  /** The backend verifies the proof against the real Blink account id, so the challenge
   *  must name the custodial owner id, not the registry's shared placeholder. */
  it('builds the challenge from the custodial owner id and the wallet pubkey', async () => {
    await renderTransfer();
    await flushEffects();

    const { signChallenge } = mockBuildProof.mock.calls[0][0];
    expect(signChallenge('03abc')).toMatch(/^migrate:owner-1-03abc-\d+$/);
  });

  /** The signed challenge and the mutation must name the same moment, or the backend
   *  measures the freshness window against a timestamp it was never given. A second call
   *  to currentProofTimestamp would surface here as a mismatch. */
  it('signs and commits against a single timestamp', async () => {
    mockCurrentProofTimestamp.mockReturnValueOnce(1_700_000_000).mockReturnValueOnce(2_700_000_000);
    await renderTransfer();
    await flushEffects();

    const challenge = mockBuildProof.mock.calls[0][0].signChallenge('03abc');
    const { proofTimestamp } = mockTransfer.mock.calls[0][0].variables.input;
    expect(challenge).toBe(`migrate:owner-1-03abc-${proofTimestamp}`);
  });

  it('settles as transferred once every identifier moved', async () => {
    const { result } = await renderTransfer();
    await flushEffects();

    expect(result.current.outcome).toBe(MigrationLnAddressOutcome.Transferred);
  });

  /** Nothing left to move is still a settled outcome, not a failure. */
  it('treats already-transferred and skipped identifiers as settled', async () => {
    mockTransfer.mockResolvedValue(
      payload([
        {
          identifier: 'user',
          status: MigrationLnAddressTransferStatus.AlreadyTransferred,
        },
        {
          identifier: 'phone',
          status: MigrationLnAddressTransferStatus.SkippedNotRegistered,
        },
      ]),
    );
    const { result } = await renderTransfer();
    await flushEffects();

    expect(result.current.outcome).toBe(MigrationLnAddressOutcome.Transferred);
  });

  /** No identifiers to move is a settled success; a missing payload is not — it is an
   *  unverified transfer that must not unlock the commit. */
  it('settles as transferred when there is nothing to move', async () => {
    mockTransfer.mockResolvedValue(payload([]));
    const { result } = await renderTransfer();
    await flushEffects();

    expect(result.current.outcome).toBe(MigrationLnAddressOutcome.Transferred);
  });

  /** An answer with nothing in it leaves the address unaccounted for, so it settles as a
   *  rejection rather than a false success — but not as a proof failure: the signature the
   *  commit needs was produced, so the commit is unaffected and the migration goes on. */
  it('settles an empty payload as rejected rather than a false success', async () => {
    mockTransfer.mockResolvedValue({ data: undefined });
    const { result } = await renderTransfer();
    await flushEffects();

    expect(result.current.outcome).toBe(MigrationLnAddressOutcome.Rejected);
    expect(mockReportError).toHaveBeenCalledWith(
      'Migration ln-address empty payload',
      expect.any(Error),
    );
  });

  it('hands a missing device key to support as account-missing, without the mutation', async () => {
    mockBuildProof.mockResolvedValue({ status: MigrationSdkStatus.NoMnemonic });
    const { result } = await renderTransfer();
    await flushEffects();

    expect(result.current.outcome).toBe(MigrationLnAddressOutcome.AccountMissing);
    expect(mockTransfer).not.toHaveBeenCalled();
    expect(mockReportError).toHaveBeenCalledWith(
      'Migration ln-address account missing',
      expect.any(Error),
    );
  });

  /** A missing device key is terminal: a retry would only replay the same answer. */
  it('does not retry after a missing device key', async () => {
    mockBuildProof.mockResolvedValue({ status: MigrationSdkStatus.NoMnemonic });
    const { result } = await renderTransfer();
    await flushEffects();
    expect(result.current.outcome).toBe(MigrationLnAddressOutcome.AccountMissing);

    await act(() => result.current.retry());
    await flushEffects();

    expect(mockBuildProof).toHaveBeenCalledTimes(1);
  });

  /**
   * A device that cannot sign is not an address the server refused, and the two must not
   * share an outcome: the commit signs the same proof through the same SDK chain, so
   * telling this user their funds move anyway would break the promise moments later. It is
   * the one re-point failure the migration still hands over.
   */
  it('settles a failed proof apart from a refusal, as a proof failure', async () => {
    mockBuildProof.mockResolvedValue({
      status: MigrationSdkStatus.Failed,
      error: new Error('sdk down'),
    });
    const { result } = await renderTransfer();
    await flushEffects();

    expect(result.current.outcome).toBe(MigrationLnAddressOutcome.ProofFailed);
    expect(mockReportError).toHaveBeenCalledWith(
      'Migration ln-address proof',
      expect.objectContaining({ message: 'sdk down' }),
    );
  });

  /** A proof failure is as terminal as a missing device key: the same SDK would answer the
   *  same way, so a retry only spends another connect-and-sign on it. */
  it('does not retry after a failed proof', async () => {
    mockBuildProof.mockResolvedValue({
      status: MigrationSdkStatus.Failed,
      error: new Error('sdk down'),
    });
    const { result } = await renderTransfer();
    await flushEffects();
    expect(result.current.outcome).toBe(MigrationLnAddressOutcome.ProofFailed);

    await act(() => result.current.retry());
    await flushEffects();

    expect(mockBuildProof).toHaveBeenCalledTimes(1);
  });

  /** A dropped connection while signing the proof is retryable, not settled: it offers the
   *  shared retry rather than handing over, and support never hears about it. */
  it('marks a connection error during the proof as a retryable connection issue', async () => {
    mockBuildProof.mockResolvedValue({
      status: MigrationSdkStatus.ConnectionError,
      error: new Error('connection reset'),
    });
    const { result } = await renderTransfer();
    await flushEffects();

    expect(result.current.outcome).toBe(MigrationLnAddressOutcome.ConnectionIssue);
    expect(mockTransfer).not.toHaveBeenCalled();
    expect(mockReportError).not.toHaveBeenCalled();
  });

  it('retries after a proof connection error and can then settle', async () => {
    mockBuildProof
      .mockResolvedValueOnce({
        status: MigrationSdkStatus.ConnectionError,
        error: new Error('connection reset'),
      })
      .mockResolvedValue(okProof);
    const { result } = await renderTransfer();
    await flushEffects();
    expect(result.current.outcome).toBe(MigrationLnAddressOutcome.ConnectionIssue);

    await act(() => result.current.retry());
    await flushEffects();

    expect(result.current.outcome).toBe(MigrationLnAddressOutcome.Transferred);
    expect(mockTransfer).toHaveBeenCalledTimes(1);
  });

  /** The refusal the banner on the commit screen actually describes: the server would not
   *  move the address, which costs the migration nothing else. */
  it('settles a top-level rejection as rejected', async () => {
    mockTransfer.mockResolvedValue(payload([], [{ message: 'flag off' }]));
    const { result } = await renderTransfer();
    await flushEffects();

    expect(result.current.outcome).toBe(MigrationLnAddressOutcome.Rejected);
    expect(mockReportError).toHaveBeenCalledWith(
      'Migration ln-address rejected',
      expect.objectContaining({ message: 'flag off' }),
    );
  });

  it('settles a FAILED identifier as rejected and reports which one', async () => {
    mockTransfer.mockResolvedValue(
      payload([{ identifier: 'user', status: MigrationLnAddressTransferStatus.Failed }]),
    );
    const { result } = await renderTransfer();
    await flushEffects();

    expect(result.current.outcome).toBe(MigrationLnAddressOutcome.Rejected);
    expect(mockReportError).toHaveBeenCalledWith(
      'Migration ln-address result failed',
      expect.objectContaining({ message: 'user' }),
    );
  });

  it('marks a dropped network as a connection issue, not a rejection', async () => {
    mockTransfer.mockRejectedValue(networkError());
    const { result } = await renderTransfer();
    await flushEffects();

    expect(result.current.outcome).toBe(MigrationLnAddressOutcome.ConnectionIssue);
    expect(mockReportError).not.toHaveBeenCalled();
  });

  /** The proof was signed before the mutation went out, so a throw from the mutation leaves
   *  the commit with everything it needs: a rejection, not a proof failure. */
  it('settles a non-network throw as rejected', async () => {
    mockTransfer.mockRejectedValue(new Error('boom'));
    const { result } = await renderTransfer();
    await flushEffects();

    expect(result.current.outcome).toBe(MigrationLnAddressOutcome.Rejected);
    expect(mockReportError).toHaveBeenCalledWith('Migration ln-address failed', expect.any(Error));
  });

  it('does not fire while the caller is skipping', async () => {
    const { result } = await renderTransfer({ skip: true });
    await flushEffects();

    expect(mockBuildProof).not.toHaveBeenCalled();
    expect(result.current.outcome).toBe(MigrationLnAddressOutcome.Pending);
  });

  it('waits for both account ids before firing', async () => {
    const { rerender } = await renderHook(
      ({ custodialAccountId }: { custodialAccountId: string | null }) =>
        useMigrationLnAddressTransfer({
          custodialAccountId,
          selfCustodialAccountId: 'sc-1',
          skip: false,
        }),
      { initialProps: { custodialAccountId: null as string | null } },
    );
    await flushEffects();
    expect(mockBuildProof).not.toHaveBeenCalled();

    await rerender({ custodialAccountId: 'owner-1' });
    await flushEffects();

    expect(mockBuildProof).toHaveBeenCalledTimes(1);
  });

  it('fires once however often it re-renders', async () => {
    const { rerender } = await renderTransfer();
    await flushEffects();
    await rerender({});
    await flushEffects();

    expect(mockTransfer).toHaveBeenCalledTimes(1);
  });

  it('retries a connection issue with a fresh attempt', async () => {
    mockTransfer.mockRejectedValueOnce(networkError());
    const { result } = await renderTransfer();
    await flushEffects();
    expect(result.current.outcome).toBe(MigrationLnAddressOutcome.ConnectionIssue);

    await act(() => result.current.retry());
    await flushEffects();

    expect(mockTransfer).toHaveBeenCalledTimes(2);
    expect(result.current.outcome).toBe(MigrationLnAddressOutcome.Transferred);
  });

  /** A superseded attempt — retried (via the screen's shared retry) while its first run was
   *  still in flight — must not apply its late outcome over the newer one; the isActive
   *  cleanup guard drops it. */
  it("drops a superseded attempt's late outcome", async () => {
    let resolveFirstProof: (result: unknown) => void = () => {};
    mockBuildProof
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveFirstProof = resolve;
        }),
      )
      .mockResolvedValue(okProof);

    const { result } = await renderTransfer();
    await flushEffects();
    expect(result.current.outcome).toBe(MigrationLnAddressOutcome.Pending);

    await act(() => result.current.retry());
    await flushEffects();
    expect(result.current.outcome).toBe(MigrationLnAddressOutcome.Transferred);

    await act(async () => {
      resolveFirstProof({ status: MigrationSdkStatus.NoMnemonic });
      await flushEffects();
    });

    /** The one outcome covers every kind at once: a superseded answer landing in any of
     *  them would hand a completed re-point to support. */
    expect(result.current.outcome).toBe(MigrationLnAddressOutcome.Transferred);
  });

  /** The shared retry button fires every source; a completed re-point must not re-run the
   *  expensive connect-and-sign for a source that already settled. */
  it('does not re-fire a completed transfer on a shared retry', async () => {
    const { result } = await renderTransfer();
    await flushEffects();
    expect(result.current.outcome).toBe(MigrationLnAddressOutcome.Transferred);

    await act(() => result.current.retry());
    await flushEffects();

    expect(mockTransfer).toHaveBeenCalledTimes(1);
  });

  /**
   * The SDK connect-and-sign can stall under its storage-dir lock without ever throwing,
   * and an attempt that never answers reports nothing at all: the commit screen would hold
   * Approve off for good with no message and no retry. The bounded wait turns that silence
   * into the same recoverable offer a dropped connection gets.
   */
  it('offers the retry when the re-point stalls without ever answering', async () => {
    jest.useFakeTimers();
    try {
      mockBuildProof.mockReturnValue(
        new Promise(() => {
          /** Never settles: the stall this bound exists for. */
        }),
      );
      const { result } = await renderTransfer();

      await act(async () => {
        jest.advanceTimersByTime(LN_ADDRESS_TRANSFER_TIMEOUT_MS);
      });

      expect(result.current.outcome).toBe(MigrationLnAddressOutcome.ConnectionIssue);
      expect(mockReportError).toHaveBeenCalledWith(
        'Migration ln-address stalled',
        expect.any(Error),
      );
    } finally {
      jest.useRealTimers();
    }
  });

  /**
   * The proof is built before `run`'s own try, so a keychain that throws rejects it. That
   * is a failure of the proof the commit signs too, not a wait that ran out, and support
   * must not be told the attempt stalled when it threw.
   *
   * A stall stays retryable however often it happens: the attempt may still be in the air,
   * and the screen keeps its contact-support button on throughout, so a retry that cannot
   * land is never the user's only way out.
   */
  it('settles a throw before the mutation as a proof failure rather than a stall', async () => {
    mockBuildProof.mockRejectedValue(new Error('keychain unavailable'));

    const { result } = await renderTransfer();
    await flushEffects();

    expect(result.current.outcome).toBe(MigrationLnAddressOutcome.ProofFailed);
    expect(mockReportError).toHaveBeenCalledWith('Migration ln-address threw', expect.any(Error));
  });

  /**
   * An id that flickers null mid-flight re-runs the effect, which cannot fire again
   * (the attempt number is already claimed). Dropping the in-flight answer too would
   * leave every flag false for good: no transfer, no rejection, no retry offered, and
   * Approve disabled with nothing on screen. The answer lands as long as the hook is
   * mounted.
   */
  it('settles on the answer of an attempt whose ids flickered mid-flight', async () => {
    let settleProof: (value: unknown) => void = () => undefined;
    mockBuildProof.mockReturnValue(
      new Promise((resolve) => {
        settleProof = resolve;
      }),
    );
    const { result, rerender } = await renderHook(
      ({ custodialAccountId }: { custodialAccountId: string | null }) =>
        useMigrationLnAddressTransfer({
          custodialAccountId,
          selfCustodialAccountId: 'sc-1',
          skip: false,
        }),
      { initialProps: { custodialAccountId: 'owner-1' as string | null } },
    );

    await rerender({ custodialAccountId: null });
    await rerender({ custodialAccountId: 'owner-1' });

    settleProof(okProof);
    await flushEffects();

    expect(result.current.outcome).toBe(MigrationLnAddressOutcome.Transferred);
    expect(mockTransfer).toHaveBeenCalledTimes(1);
  });

  /** The bound is not a deadline the happy path races: an attempt that answers in time
   *  settles on its own answer and never reports a stall. */
  it('does not report a stall on an attempt that answered in time', async () => {
    const { result } = await renderTransfer();
    await flushEffects();

    expect(result.current.outcome).toBe(MigrationLnAddressOutcome.Transferred);
    expect(mockReportError).not.toHaveBeenCalled();
  });

  it('does not retry a settled rejection', async () => {
    mockTransfer.mockResolvedValue(payload([], [{ message: 'flag off' }]));
    const { result } = await renderTransfer();
    await flushEffects();
    expect(result.current.outcome).toBe(MigrationLnAddressOutcome.Rejected);

    await act(() => result.current.retry());
    await flushEffects();

    expect(mockTransfer).toHaveBeenCalledTimes(1);
  });
});
