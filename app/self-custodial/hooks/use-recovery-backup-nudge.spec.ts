import {
  RecoveryBackupNudgeVariant,
  useRecoveryBackupNudge,
} from '@app/self-custodial/hooks/use-recovery-backup-nudge';
import { RecoveryBundleStatus } from '@app/self-custodial/hooks/use-recovery-bundle-status';
import { Network as mockSparkNetwork } from '@breeztech/breez-sdk-spark-react-native';
import { act, renderHook, waitFor } from '@testing-library/react-native';

// Matches the convention in use-backup-nudge-state.spec: a bare functional
// mock rather than the storage mock, which is not wired in this environment.
const mockGetItem = jest.fn<Promise<string | null>, [key: string]>();
const mockSetItem = jest.fn().mockResolvedValue(undefined);
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: (key: string) => mockGetItem(key),
  setItem: (key: string, value: string) => mockSetItem(key, value),
}));

const mockStatus = jest.fn();
jest.mock('@app/self-custodial/hooks/use-recovery-bundle-status', () => ({
  ...jest.requireActual('@app/self-custodial/hooks/use-recovery-bundle-status'),
  useRecoveryBundleStatus: () => mockStatus(),
}));

const mockAccount = jest.fn();
jest.mock('@app/hooks/use-account-registry', () => ({
  useAccountRegistry: () => ({ activeAccount: mockAccount() }),
}));

let mockActiveNetwork = mockSparkNetwork.Regtest;
jest.mock('@app/self-custodial/hooks/use-spark-network', () => ({
  useSparkNetwork: () => mockActiveNetwork,
}));

const SAVED_AT = 1_700_000_000_000;
const selfCustodial = { id: 'account-1', type: 'self-custodial' };

/** The balance gate now lives in the status hook, which this spec mocks, so a
 *  test sets it there rather than passing it in. */
const renderNudge = (hasBalance: boolean) => {
  const current = mockStatus();
  mockStatus.mockReturnValue({ ...current, hasNothingToRecover: !hasBalance });
  return renderHook(() => useRecoveryBackupNudge());
};

describe('useRecoveryBackupNudge', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockActiveNetwork = mockSparkNetwork.Regtest;
    mockGetItem.mockResolvedValue(null);
    mockSetItem.mockResolvedValue(undefined);
    mockAccount.mockReturnValue(selfCustodial);
    mockStatus.mockReturnValue({
      status: RecoveryBundleStatus.Fresh,
      savedAt: SAVED_AT,
      leafCount: 3,
      isOnlyOnThisDevice: false,
    });
  });

  it('shows nothing while the bundle state is still unknown', async () => {
    mockStatus.mockReturnValue({
      status: RecoveryBundleStatus.Unknown,
      savedAt: null,
      leafCount: null,
      isOnlyOnThisDevice: false,
    });
    const { result } = await renderNudge(true);
    await waitFor(() => expect(result.current.variant).toBeNull());
  });

  it('shows nothing on a custodial account', async () => {
    mockAccount.mockReturnValue({ id: 'c', type: 'custodial' });
    mockStatus.mockReturnValue({
      status: RecoveryBundleStatus.Missing,
      savedAt: null,
      leafCount: null,
      isOnlyOnThisDevice: false,
    });
    const { result } = await renderNudge(true);
    await waitFor(() => expect(result.current.variant).toBeNull());
  });

  describe('no backup saved', () => {
    beforeEach(() => {
      mockStatus.mockReturnValue({
        status: RecoveryBundleStatus.Missing,
        savedAt: null,
        leafCount: null,
        isOnlyOnThisDevice: false,
      });
    });

    it('stays quiet on an empty wallet', async () => {
      // Nothing could be backed up yet; this is the ordinary state of a fresh
      // wallet, not a problem to nag about.
      const { result } = await renderNudge(false);
      await waitFor(() => expect(result.current.variant).toBeNull());
    });

    it('warns once there are funds with no recovery path', async () => {
      const { result } = await renderNudge(true);
      await waitFor(() => expect(result.current.variant).toBe(RecoveryBackupNudgeVariant.Missing));
    });

    it('cannot be dismissed away', async () => {
      const { result } = await renderNudge(true);
      await waitFor(() => expect(result.current.variant).toBe(RecoveryBackupNudgeVariant.Missing));

      result.current.dismiss();

      // Funds with no recovery path is a condition, not a reminder.
      await waitFor(() => expect(result.current.variant).toBe(RecoveryBackupNudgeVariant.Missing));
    });
  });

  describe('backup out of date', () => {
    beforeEach(() => {
      mockStatus.mockReturnValue({
        status: RecoveryBundleStatus.Stale,
        savedAt: SAVED_AT,
        leafCount: 3,
        isOnlyOnThisDevice: false,
      });
    });

    it('reminds the user', async () => {
      const { result } = await renderNudge(true);
      await waitFor(() => expect(result.current.variant).toBe(RecoveryBackupNudgeVariant.Stale));
    });

    it('stays dismissed for the staleness the user saw', async () => {
      mockGetItem.mockResolvedValue(String(SAVED_AT + 1000));
      const { result } = await renderNudge(true);
      await waitFor(() => expect(result.current.variant).toBeNull());
    });

    it('returns after the bundle is refreshed and goes stale again', async () => {
      // Dismissal predates the current save, so it covered an older staleness.
      mockGetItem.mockResolvedValue(String(SAVED_AT - 1000));
      const { result } = await renderNudge(true);
      await waitFor(() => expect(result.current.variant).toBe(RecoveryBackupNudgeVariant.Stale));
    });

    /** A wallet emptied after a bundle was saved reports Stale forever: the
     *  exporter refuses to rebuild with no leaves, so the recorded balance
     *  never catches up with the zero. Nagging about a backup of nothing is the
     *  false alarm this feature exists to avoid.
     *
     *  Asserted by flipping the balance on an already-settled hook: a bare
     *  `toBeNull` would pass on the first render, before the dismissal read
     *  lands, and prove nothing. */
    it('stays quiet once the wallet has been emptied', async () => {
      const settled = mockStatus();
      mockStatus.mockReturnValue({ ...settled, hasNothingToRecover: false });
      const { result, rerender } = await renderHook(() => useRecoveryBackupNudge());
      await waitFor(() => expect(result.current.variant).toBe(RecoveryBackupNudgeVariant.Stale));

      mockStatus.mockReturnValue({ ...settled, hasNothingToRecover: true });
      await rerender({});

      expect(result.current.variant).toBeNull();
    });
  });

  it('stays quiet while the backup is current', async () => {
    const { result } = await renderNudge(true);
    await waitFor(() => expect(result.current.variant).toBeNull());
  });

  describe('a bundle that never left the device', () => {
    const onlyHere = (status: RecoveryBundleStatus) => {
      mockStatus.mockReturnValue({
        status,
        savedAt: SAVED_AT,
        leafCount: 3,
        isOnlyOnThisDevice: true,
      });
    };

    it('warns even though the backup is current', async () => {
      // This is the state a user reaches by skipping the export: the bundle is
      // fresh, so neither the missing nor the stale check would fire, yet the
      // only copy dies with the phone.
      onlyHere(RecoveryBundleStatus.Fresh);
      const { result } = await renderNudge(true);
      await waitFor(() =>
        expect(result.current.variant).toBe(RecoveryBackupNudgeVariant.OnlyOnThisDevice),
      );
    });

    it('takes precedence over staleness', async () => {
      // Both are true; saying both at once says neither well, and having no
      // copy off the device is the bigger problem.
      onlyHere(RecoveryBundleStatus.Stale);
      const { result } = await renderNudge(true);
      await waitFor(() =>
        expect(result.current.variant).toBe(RecoveryBackupNudgeVariant.OnlyOnThisDevice),
      );
    });

    /** Losing the phone loses nothing when the phone holds a backup of an empty
     *  wallet, so the balance gate covers this variant too. Flipped on a
     *  settled hook, so the assertion cannot pass on the pre-load render. */
    it('stays quiet on an emptied wallet', async () => {
      onlyHere(RecoveryBundleStatus.Fresh);
      const settled = mockStatus();
      mockStatus.mockReturnValue({ ...settled, hasNothingToRecover: false });
      const { result, rerender } = await renderHook(() => useRecoveryBackupNudge());
      await waitFor(() =>
        expect(result.current.variant).toBe(RecoveryBackupNudgeVariant.OnlyOnThisDevice),
      );

      mockStatus.mockReturnValue({ ...settled, hasNothingToRecover: true });
      await rerender({});

      expect(result.current.variant).toBeNull();
    });

    it('can be dismissed for the bundle the user saw', async () => {
      onlyHere(RecoveryBundleStatus.Fresh);
      mockGetItem.mockResolvedValue(String(SAVED_AT + 1000));
      const { result } = await renderNudge(true);
      await waitFor(() => expect(result.current.variant).toBeNull());
    });

    it('returns once the bundle is refreshed and still unexported', async () => {
      onlyHere(RecoveryBundleStatus.Fresh);
      mockGetItem.mockResolvedValue(String(SAVED_AT - 1000));
      const { result } = await renderNudge(true);
      await waitFor(() =>
        expect(result.current.variant).toBe(RecoveryBackupNudgeVariant.OnlyOnThisDevice),
      );
    });

    it('stays quiet once a copy exists off the device', async () => {
      // Exported by the user, or synced to their cloud - either way there is a
      // second copy and nothing to warn about.
      mockStatus.mockReturnValue({
        status: RecoveryBundleStatus.Fresh,
        savedAt: SAVED_AT,
        leafCount: 3,
        isOnlyOnThisDevice: false,
      });
      const { result } = await renderNudge(true);
      await waitFor(() => expect(result.current.variant).toBeNull());
    });
  });

  it('still decides when the dismissal record cannot be read', async () => {
    // An unreadable dismissal must not strand the banner in limbo: treat it as
    // never dismissed and show the warning.
    mockGetItem.mockRejectedValue(new Error('storage unavailable'));
    mockStatus.mockReturnValue({
      status: RecoveryBundleStatus.Stale,
      savedAt: SAVED_AT,
      leafCount: 3,
      isOnlyOnThisDevice: false,
    });
    const { result } = await renderNudge(true);
    await waitFor(() => expect(result.current.variant).toBe(RecoveryBackupNudgeVariant.Stale));
  });

  it('ignores a corrupt dismissal value', async () => {
    mockGetItem.mockResolvedValue('not-a-timestamp');
    mockStatus.mockReturnValue({
      status: RecoveryBundleStatus.Stale,
      savedAt: SAVED_AT,
      leafCount: 3,
      isOnlyOnThisDevice: false,
    });
    const { result } = await renderNudge(true);
    await waitFor(() => expect(result.current.variant).toBe(RecoveryBackupNudgeVariant.Stale));
  });

  describe('switching accounts', () => {
    const otherSelfCustodial = { id: 'account-2', type: 'self-custodial' };
    const dismissalReadsBy = (reads: Record<string, () => Promise<string | null>>) =>
      mockGetItem.mockImplementation((key: string) => {
        const read = reads[key.split(':')[2]];
        return read ? read() : Promise.resolve(null);
      });

    beforeEach(() => {
      mockStatus.mockReturnValue({
        status: RecoveryBundleStatus.Stale,
        savedAt: SAVED_AT,
        leafCount: 3,
        isOnlyOnThisDevice: false,
      });
    });

    it("does not judge the next account by the previous one's dismissal while its own read is pending", async () => {
      let releaseOtherRead: (value: string | null) => void = () => {};
      dismissalReadsBy({
        'account-1': () => Promise.resolve(null),
        'account-2': () =>
          new Promise((resolve) => {
            releaseOtherRead = resolve;
          }),
      });
      const { result, rerender } = await renderNudge(true);
      await waitFor(() => expect(result.current.variant).toBe(RecoveryBackupNudgeVariant.Stale));

      mockAccount.mockReturnValue(otherSelfCustodial);
      await rerender({});

      expect(result.current.variant).toBeNull();

      await act(async () => {
        releaseOtherRead(String(SAVED_AT + 1000));
      });
      expect(result.current.variant).toBeNull();
    });

    it("shows the next account's reminder when its dismissal cannot be read", async () => {
      dismissalReadsBy({
        'account-1': () => Promise.resolve(String(SAVED_AT + 1000)),
        'account-2': () => Promise.reject(new Error('storage unavailable')),
      });
      const { result, rerender } = await renderNudge(true);
      await waitFor(() => expect(mockGetItem).toHaveBeenCalledTimes(1));
      expect(result.current.variant).toBeNull();

      mockAccount.mockReturnValue(otherSelfCustodial);
      await rerender({});

      await waitFor(() => expect(result.current.variant).toBe(RecoveryBackupNudgeVariant.Stale));
    });
  });

  describe('switching networks under the same account', () => {
    beforeEach(() => {
      mockStatus.mockReturnValue({
        status: RecoveryBundleStatus.Stale,
        savedAt: SAVED_AT,
        leafCount: 3,
        isOnlyOnThisDevice: false,
      });
    });

    it('keeps a dismissal on one network from hiding the reminder on the other', async () => {
      // The bundle state is per network, so the backup the user dismissed on
      // one network says nothing about the one on the other.
      mockGetItem.mockImplementation((key: string) =>
        Promise.resolve(key.includes(':mainnet:') ? null : String(SAVED_AT + 1000)),
      );
      const { result, rerender } = await renderNudge(true);
      await waitFor(() => expect(mockGetItem).toHaveBeenCalledTimes(1));
      await act(async () => {
        await Promise.resolve();
      });
      expect(result.current.variant).toBeNull();

      mockActiveNetwork = mockSparkNetwork.Mainnet;
      await rerender({});

      await waitFor(() => expect(result.current.variant).toBe(RecoveryBackupNudgeVariant.Stale));
    });

    it('reads and writes the dismissal under the account and the network', async () => {
      const { result } = await renderNudge(true);
      await waitFor(() => expect(result.current.variant).toBe(RecoveryBackupNudgeVariant.Stale));

      await act(async () => {
        result.current.dismiss();
      });

      const key = 'recoveryBackupNudgeDismissedAt:regtest:account-1';
      expect(mockGetItem).toHaveBeenCalledWith(key);
      expect(mockSetItem).toHaveBeenCalledWith(key, expect.any(String));
    });
  });

  describe('reading and writing the dismissal', () => {
    it('does not set state after the screen is gone', async () => {
      // The read outlives a quick navigation away; writing into an unmounted
      // hook is a warning at best and a leak at worst.
      let releaseRead: (value: string | null) => void = () => {};
      mockGetItem.mockReturnValue(
        new Promise((resolve) => {
          releaseRead = resolve;
        }),
      );
      const { unmount } = await renderNudge(true);

      await unmount();
      await act(async () => {
        releaseRead(String(SAVED_AT));
      });
      // No act() warning and no throw is the assertion; reaching here means the
      // late resolution was ignored.
      expect(mockGetItem).toHaveBeenCalledTimes(1);
    });

    it('still hides the banner when the dismissal cannot be written', async () => {
      // Storage failing is not a reason to keep showing a banner the user just
      // dismissed; it only means it comes back next launch.
      mockSetItem.mockRejectedValue(new Error('disk full'));
      mockStatus.mockReturnValue({
        status: RecoveryBundleStatus.Stale,
        savedAt: SAVED_AT,
        leafCount: 3,
        isOnlyOnThisDevice: false,
      });
      const { result } = await renderNudge(true);
      await waitFor(() => expect(result.current.variant).toBe(RecoveryBackupNudgeVariant.Stale));

      await act(async () => {
        result.current.dismiss();
      });

      expect(result.current.variant).toBeNull();
    });

    it('ignores dismissal without an account', async () => {
      mockAccount.mockReturnValue(null);
      const { result } = await renderNudge(true);
      await waitFor(() => expect(result.current.variant).toBeNull());

      await act(async () => {
        result.current.dismiss();
      });

      expect(mockSetItem).not.toHaveBeenCalled();
    });
  });
});
