import { useSelfCustodialHistorySyncing } from '@app/hooks/use-self-custodial-history-syncing';
import {
  emitWalletSynced,
  resetWalletSyncedForTests,
} from '@app/self-custodial/providers/wallet-synced';
import { ActiveWalletStatus } from '@app/types/wallet';
import { act, renderHook } from '@testing-library/react-native';

const mockWallet: { connectedAccountId: string | null; status: ActiveWalletStatus } = {
  connectedAccountId: 'account-1',
  status: ActiveWalletStatus.Ready,
};
jest.mock('@app/self-custodial/providers/wallet', () => ({
  useSelfCustodialWallet: () => mockWallet,
}));

describe('useSelfCustodialHistorySyncing', () => {
  beforeEach(async () => {
    resetWalletSyncedForTests();
    mockWallet.connectedAccountId = 'account-1';
    mockWallet.status = ActiveWalletStatus.Ready;
  });

  it("is syncing until the wallet's first sync lands", async () => {
    const { result } = await renderHook(() => useSelfCustodialHistorySyncing());
    expect(result.current).toBe(true);

    await act(() => emitWalletSynced('account-1'));

    expect(result.current).toBe(false);
  });

  it('is done at once for a wallet that already synced this session', async () => {
    emitWalletSynced('account-1');

    const { result } = await renderHook(() => useSelfCustodialHistorySyncing());

    expect(result.current).toBe(false);
  });

  it("ignores another account's sync", async () => {
    const { result } = await renderHook(() => useSelfCustodialHistorySyncing());

    await act(() => emitWalletSynced('account-2'));

    expect(result.current).toBe(true);
  });

  it('is syncing while the SDK is still connecting', async () => {
    mockWallet.connectedAccountId = null;
    mockWallet.status = ActiveWalletStatus.Loading;

    const { result } = await renderHook(() => useSelfCustodialHistorySyncing());

    expect(result.current).toBe(true);
  });

  it('stops waiting when the wallet is offline or failed, so no spinner runs forever', async () => {
    mockWallet.status = ActiveWalletStatus.Offline;
    const { result, rerender } = await renderHook(() => useSelfCustodialHistorySyncing());
    expect(result.current).toBe(false);

    mockWallet.status = ActiveWalletStatus.Error;
    await rerender({});
    expect(result.current).toBe(false);
  });
});
