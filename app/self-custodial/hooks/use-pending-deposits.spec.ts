import { WalletCurrency } from '@app/graphql/generated';

import { usePendingDeposits } from '@app/self-custodial/hooks';
import { DepositStatus, type PendingDeposit } from '@app/types/payment';
import { AccountType } from '@app/types/wallet';
import { act, renderHook } from '@testing-library/react-native';

const mockListPendingDeposits = jest.fn();
let mockListPendingDepositsImpl: typeof mockListPendingDeposits | undefined =
  mockListPendingDeposits;
let mockWallets: unknown[] = [];

/**
 * Stands in for a screen that is focused from mount onwards: react-navigation
 * runs the effect in a real useEffect and honours the cleanup it returns, so
 * the hook's generation guard is exercised the way it is in the app.
 */
jest.mock('@react-navigation/native', () => {
  const ReactActual = jest.requireActual('react');
  return {
    useFocusEffect: (effect: () => (() => void) | undefined) => {
      ReactActual.useEffect(effect, [effect]);
    },
  };
});

jest.mock('@app/hooks/use-payments', () => ({
  usePayments: () => ({ listPendingDeposits: mockListPendingDepositsImpl }),
}));

let mockActiveAccount: { id: string; type?: AccountType } | null = { id: 'acct-1' };
let mockConnectedAccountId: string | null = null;

jest.mock('@app/hooks/use-account-registry', () => ({
  useAccountRegistry: () => ({ activeAccount: mockActiveAccount }),
}));

jest.mock('@app/self-custodial/providers/wallet', () => ({
  useSelfCustodialWallet: () => ({
    wallets: mockWallets,
    connectedAccountId: mockConnectedAccountId,
  }),
}));

const deposit = (overrides: Partial<PendingDeposit> = {}): PendingDeposit => ({
  id: 'abc:0',
  txid: 'abc',
  vout: 0,
  amount: { amount: 5_000, currency: WalletCurrency.Btc, currencyCode: 'BTC' },
  status: DepositStatus.Immature,
  errorReason: null,
  ...overrides,
});

const flush = async () =>
  act(async () => {
    await Promise.resolve();
  });

describe('usePendingDeposits', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockListPendingDepositsImpl = mockListPendingDeposits;
    mockWallets = [];
    mockActiveAccount = { id: 'acct-1' };
    mockConnectedAccountId = null;
  });

  it('returns the fetched deposits', async () => {
    mockListPendingDeposits.mockResolvedValue({ deposits: [deposit()] });

    const { result } = await renderHook(() => usePendingDeposits());
    await flush();

    expect(result.current.deposits).toEqual([deposit()]);
  });

  it('no-ops without a listPendingDeposits adapter (custodial / loading)', async () => {
    mockListPendingDepositsImpl = undefined;

    const { result } = await renderHook(() => usePendingDeposits());
    await flush();

    expect(result.current.deposits).toEqual([]);
  });

  /** The adapter reports SDK failures as an empty list plus `errors`, so
   *  committing it would wipe the badge and the banner as if the deposit had
   *  confirmed. A pull that failed has to leave the screen as it was. */
  it('keeps the known deposits when the listing comes back with errors', async () => {
    mockListPendingDeposits.mockResolvedValue({ deposits: [deposit()] });

    const { result, rerender } = await renderHook(() => usePendingDeposits());
    await flush();
    expect(result.current.deposits).toEqual([deposit()]);

    mockListPendingDeposits.mockResolvedValue({
      deposits: [],
      errors: [{ message: 'offline' }],
    });
    mockWallets = [{ id: 'refreshed' }];
    await rerender({});
    await flush();

    expect(result.current.deposits).toEqual([deposit()]);
  });

  it('commits an empty list when the listing succeeds with no deposits', async () => {
    mockListPendingDeposits.mockResolvedValue({ deposits: [deposit()] });

    const { result, rerender } = await renderHook(() => usePendingDeposits());
    await flush();

    mockListPendingDeposits.mockResolvedValue({ deposits: [], errors: [] });
    mockWallets = [{ id: 'refreshed' }];
    await rerender({});
    await flush();

    expect(result.current.deposits).toEqual([]);
  });

  it('keeps the same array identity when a refetch returns an unchanged list', async () => {
    mockListPendingDeposits.mockImplementation(() =>
      // A fresh array each call: only the identity guard can keep state stable.
      Promise.resolve({ deposits: [deposit()] }),
    );

    const { result, rerender } = await renderHook(() => usePendingDeposits());
    await flush();
    const first = result.current.deposits;

    mockWallets = [{ id: 'refreshed' }]; // wallet refresh triggers a refetch
    await rerender({});
    await flush();

    expect(result.current.deposits).toEqual([deposit()]);
    expect(result.current.deposits).toBe(first);
  });

  it('commits a status-only change so Immature -> Claimable propagates', async () => {
    mockListPendingDeposits.mockResolvedValue({
      deposits: [deposit({ status: DepositStatus.Immature })],
    });

    const { result, rerender } = await renderHook(() => usePendingDeposits());
    await flush();
    expect(result.current.deposits[0].status).toBe(DepositStatus.Immature);

    mockListPendingDeposits.mockResolvedValue({
      deposits: [deposit({ status: DepositStatus.Claimable })],
    });
    mockWallets = [{ id: 'refreshed' }];
    await rerender({});
    await flush();

    expect(result.current.deposits[0].status).toBe(DepositStatus.Claimable);
  });

  it('fetches once on mount (the focus effect owns the mount fetch)', async () => {
    mockListPendingDeposits.mockResolvedValue({ deposits: [] });

    await renderHook(() => usePendingDeposits());
    await flush();

    expect(mockListPendingDeposits).toHaveBeenCalledTimes(1);
  });

  it('keeps the deposits through a same-account SDK teardown (transient adapter loss)', async () => {
    mockListPendingDeposits.mockResolvedValue({ deposits: [deposit()] });

    const { result, rerender } = await renderHook(() => usePendingDeposits());
    await flush();
    expect(result.current.deposits).toEqual([deposit()]);

    // Spark-network flip / manual retry: the lifecycle effect nulls the sdk and
    // empties the wallets while the SAME account reconnects.
    mockListPendingDepositsImpl = undefined;
    mockWallets = [];
    await rerender({});
    await flush();

    expect(result.current.deposits).toEqual([deposit()]);
  });

  it('clears the deposits when the active account changes', async () => {
    mockListPendingDeposits.mockResolvedValue({ deposits: [deposit()] });

    const { result, rerender } = await renderHook(() => usePendingDeposits());
    await flush();
    expect(result.current.deposits).toEqual([deposit()]);

    mockActiveAccount = { id: 'acct-2' };
    mockListPendingDepositsImpl = undefined;
    await rerender({});
    await flush();

    expect(result.current.deposits).toEqual([]);
  });

  it('ignores an in-flight listing that resolves after the adapter disappears', async () => {
    let resolveListing: (value: { deposits: PendingDeposit[] }) => void = () => {};
    mockListPendingDeposits.mockReturnValue(
      new Promise<{ deposits: PendingDeposit[] }>((resolve) => {
        resolveListing = resolve;
      }),
    );

    const { result, rerender } = await renderHook(() => usePendingDeposits());

    mockListPendingDepositsImpl = undefined;
    await rerender({});
    await flush();
    expect(result.current.deposits).toEqual([]);

    await act(() => {
      resolveListing({ deposits: [deposit()] });
    });
    await flush();

    expect(result.current.deposits).toEqual([]);
  });

  it('exposes refetch, resolving after the fresh listing is committed', async () => {
    mockListPendingDeposits.mockResolvedValue({ deposits: [] });

    const { result } = await renderHook(() => usePendingDeposits());
    await flush();

    mockListPendingDeposits.mockResolvedValue({ deposits: [deposit()] });
    await act(async () => {
      await result.current.refetch();
    });

    expect(result.current.deposits).toEqual([deposit()]);
  });

  it("keeps the empty list's identity across an account change (no redundant commit)", async () => {
    mockListPendingDeposits.mockResolvedValue({ deposits: [] });

    const { result, rerender } = await renderHook(() => usePendingDeposits());
    await flush();
    const empty = result.current.deposits;

    mockActiveAccount = { id: 'acct-2' };
    await rerender({});
    await flush();

    expect(result.current.deposits).toBe(empty);
  });

  it('refetch converges on a superseding listing before resolving', async () => {
    mockListPendingDeposits.mockResolvedValue({ deposits: [] });

    const { result, rerender } = await renderHook(() => usePendingDeposits());
    await flush();

    // First explicit refetch listing, deferred.
    let resolveFirst: (value: { deposits: PendingDeposit[] }) => void = () => {};
    mockListPendingDeposits.mockReturnValueOnce(
      new Promise<{ deposits: PendingDeposit[] }>((resolve) => {
        resolveFirst = resolve;
      }),
    );
    // The superseding listing (fired by the wallets refresh), also deferred.
    let resolveSecond: (value: { deposits: PendingDeposit[] }) => void = () => {};
    mockListPendingDeposits.mockReturnValueOnce(
      new Promise<{ deposits: PendingDeposit[] }>((resolve) => {
        resolveSecond = resolve;
      }),
    );

    let refetchSettled = false;
    let refetchPromise: Promise<void> = Promise.resolve();
    await act(() => {
      refetchPromise = result.current.refetch().then(() => {
        refetchSettled = true;
      });
    });

    // A wallet refresh lands mid-listing and supersedes the refetch's fetch.
    mockWallets = [{ id: 'refreshed' }];
    await rerender({});
    await flush();

    await act(() => {
      resolveFirst({ deposits: [deposit({ id: 'stale:0', txid: 'stale' })] });
    });
    await flush();
    // The superseded listing was discarded — refetch must keep waiting.
    expect(refetchSettled).toBe(false);
    expect(result.current.deposits).toEqual([]);

    await act(() => {
      resolveSecond({ deposits: [deposit()] });
    });
    await act(async () => {
      await refetchPromise;
    });

    expect(refetchSettled).toBe(true);
    expect(result.current.deposits).toEqual([deposit()]);
  });

  it('ignores a stale fetch that resolves after a newer one started', async () => {
    let resolveStale: (value: { deposits: PendingDeposit[] }) => void = () => {};
    const stale = new Promise<{ deposits: PendingDeposit[] }>((resolve) => {
      resolveStale = resolve;
    });
    mockListPendingDeposits.mockReturnValue(stale);

    const { result, rerender } = await renderHook(() => usePendingDeposits());

    mockListPendingDeposits.mockResolvedValue({
      deposits: [deposit({ id: 'fresh:0', txid: 'fresh' })],
    });
    mockWallets = [{ id: 'refreshed' }];
    await rerender({});
    await flush();
    expect(result.current.deposits[0]?.id).toBe('fresh:0');

    await act(() => {
      resolveStale({ deposits: [deposit({ id: 'stale:0', txid: 'stale' })] });
    });
    await flush();

    expect(result.current.deposits[0]?.id).toBe('fresh:0');
  });

  it('refetch keeps waiting when another listing supersedes the one it was converging on', async () => {
    mockListPendingDeposits.mockResolvedValue({ deposits: [] });

    const { result, rerender } = await renderHook(() => usePendingDeposits());
    await flush();

    const resolvers: ((value: { deposits: PendingDeposit[] }) => void)[] = [];
    const deferred = () =>
      new Promise<{ deposits: PendingDeposit[] }>((resolve) => {
        resolvers.push(resolve);
      });
    mockListPendingDeposits
      .mockReturnValueOnce(deferred())
      .mockReturnValueOnce(deferred())
      .mockReturnValueOnce(deferred());

    let refetchSettled = false;
    let refetchPromise: Promise<void> = Promise.resolve();
    await act(() => {
      refetchPromise = result.current.refetch().then(() => {
        refetchSettled = true;
      });
    });

    // Second listing supersedes the refetch's own listing.
    mockWallets = [{ id: 'refresh-1' }];
    await rerender({});
    await flush();

    // Refetch's own listing settles; refetch now converges on the second one.
    await act(() => {
      resolvers[0]({ deposits: [] });
    });
    await flush();
    expect(refetchSettled).toBe(false);

    // A third listing lands while refetch is awaiting the second.
    mockWallets = [{ id: 'refresh-2' }];
    await rerender({});
    await flush();

    await act(() => {
      resolvers[1]({ deposits: [deposit({ id: 'second:0', txid: 'second' })] });
    });
    await flush();
    expect(refetchSettled).toBe(false);
    expect(result.current.deposits).toEqual([]);

    await act(() => {
      resolvers[2]({ deposits: [deposit()] });
    });
    await act(async () => {
      await refetchPromise;
    });

    expect(mockListPendingDeposits).toHaveBeenCalledTimes(4);
    expect(refetchSettled).toBe(true);
    expect(result.current.deposits).toEqual([deposit()]);
  });

  /**
   * The provider tears down its SDK after its descendants' effects, so for one commit
   * on every switch between self-custodial accounts the adapter still lists the previous
   * account's wallet beside the new active account.
   */
  describe('the commit where the self-custodial account switches', () => {
    const selfCustodial = (id: string) => ({ id, type: AccountType.SelfCustodial });

    it("lists nothing through the previous account's connection", async () => {
      mockListPendingDeposits.mockResolvedValue({ deposits: [deposit()] });
      mockActiveAccount = selfCustodial('sc-2');
      mockConnectedAccountId = 'sc-1';

      const { result } = await renderHook(() => usePendingDeposits());
      await flush();

      expect(mockListPendingDeposits).not.toHaveBeenCalled();
      expect(result.current.deposits).toEqual([]);
    });

    it("keeps the previous account's deposits off the new one when its wallet refreshes", async () => {
      mockListPendingDeposits.mockResolvedValue({ deposits: [deposit()] });
      mockActiveAccount = selfCustodial('sc-1');
      mockConnectedAccountId = 'sc-1';

      const { result, rerender } = await renderHook(() => usePendingDeposits());
      await flush();
      expect(result.current.deposits).toEqual([deposit()]);

      // The switch lands in the same commit as a refresh from the old connection.
      mockActiveAccount = selfCustodial('sc-2');
      mockWallets = [{ id: 'refreshed-by-sc-1' }];
      await rerender({});
      await flush();

      expect(result.current.deposits).toEqual([]);
      expect(mockListPendingDeposits).toHaveBeenCalledTimes(1);
    });

    it("lists the new account's deposits once the connection catches up", async () => {
      mockListPendingDeposits.mockResolvedValue({ deposits: [deposit()] });
      mockActiveAccount = selfCustodial('sc-2');
      mockConnectedAccountId = 'sc-1';

      const { result, rerender } = await renderHook(() => usePendingDeposits());
      await flush();
      expect(mockListPendingDeposits).not.toHaveBeenCalled();

      mockConnectedAccountId = 'sc-2';
      await rerender({});
      await flush();

      expect(mockListPendingDeposits).toHaveBeenCalledTimes(1);
      expect(result.current.deposits).toEqual([deposit()]);
    });

    it("still lists a custodial account's deposits, which have no connection", async () => {
      mockListPendingDeposits.mockResolvedValue({ deposits: [deposit()] });
      mockActiveAccount = { id: 'custodial', type: AccountType.Custodial };
      mockConnectedAccountId = null;

      const { result } = await renderHook(() => usePendingDeposits());
      await flush();

      expect(result.current.deposits).toEqual([deposit()]);
    });
  });
});
