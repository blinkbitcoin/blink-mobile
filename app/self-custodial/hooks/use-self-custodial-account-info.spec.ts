import { useSelfCustodialAccountInfo } from '@app/self-custodial/hooks/use-self-custodial-account-info';
import { act, renderHook, waitFor } from '@testing-library/react-native';

const mockGetWalletInfo = jest.fn();
const mockGetLightningAddress = jest.fn();
const mockUseSelfCustodialWallet = jest.fn();

jest.mock('@app/self-custodial/bridge', () => ({
  getWalletInfo: (...args: unknown[]) => mockGetWalletInfo(...args),
  getLightningAddress: (...args: unknown[]) => mockGetLightningAddress(...args),
}));

jest.mock('@app/self-custodial/providers/wallet', () => ({
  useSelfCustodialWallet: () => mockUseSelfCustodialWallet(),
}));

const mockSdk = { id: 'sdk' };

describe('useSelfCustodialAccountInfo', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('flips to loading=false with an unavailable-error when sdk is null (no infinite spinner offline)', async () => {
    mockUseSelfCustodialWallet.mockReturnValue({ sdk: null });

    const { result } = await renderHook(() => useSelfCustodialAccountInfo());

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.identityPubkey).toBe('');
    expect(result.current.lightningAddress).toBeNull();
    expect(result.current.error).toBeInstanceOf(Error);
    expect(result.current.error?.message).toBe('Self-custodial wallet unavailable');
    expect(mockGetWalletInfo).not.toHaveBeenCalled();
  });

  it('flips back to loading=true and clears the unavailable-error when sdk transitions from null to a value', async () => {
    mockUseSelfCustodialWallet.mockReturnValue({ sdk: null });
    mockGetWalletInfo.mockResolvedValue({ identityPubkey: 'pubkey-after-recovery' });
    mockGetLightningAddress.mockResolvedValue({
      lightningAddress: 'user@spark.tips',
    });

    const { result, rerender } = await renderHook(() => useSelfCustodialAccountInfo());

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).not.toBeNull();

    mockUseSelfCustodialWallet.mockReturnValue({ sdk: mockSdk });
    await rerender(undefined);

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.identityPubkey).toBe('pubkey-after-recovery');
    expect(result.current.lightningAddress).toBe('user@spark.tips');
    expect(result.current.error).toBeNull();
  });

  it('populates identityPubkey and lightningAddress on success', async () => {
    mockUseSelfCustodialWallet.mockReturnValue({ sdk: mockSdk });
    mockGetWalletInfo.mockResolvedValue({ identityPubkey: 'pubkey-1' });
    mockGetLightningAddress.mockResolvedValue({ lightningAddress: 'user@spark.tips' });

    const { result } = await renderHook(() => useSelfCustodialAccountInfo());

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.identityPubkey).toBe('pubkey-1');
    expect(result.current.lightningAddress).toBe('user@spark.tips');
    expect(result.current.error).toBeNull();
  });

  it('treats a missing lightning address as null without erroring', async () => {
    mockUseSelfCustodialWallet.mockReturnValue({ sdk: mockSdk });
    mockGetWalletInfo.mockResolvedValue({ identityPubkey: 'pubkey-2' });
    mockGetLightningAddress.mockRejectedValue(new Error('not registered'));

    const { result } = await renderHook(() => useSelfCustodialAccountInfo());

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.identityPubkey).toBe('pubkey-2');
    expect(result.current.lightningAddress).toBeNull();
    expect(result.current.error).toBeNull();
  });

  it('captures the error when wallet info fetch fails', async () => {
    mockUseSelfCustodialWallet.mockReturnValue({ sdk: mockSdk });
    mockGetWalletInfo.mockRejectedValue(new Error('network down'));
    mockGetLightningAddress.mockResolvedValue(undefined);

    const { result } = await renderHook(() => useSelfCustodialAccountInfo());

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.identityPubkey).toBe('');
    expect(result.current.lightningAddress).toBeNull();
    expect(result.current.error?.message).toBe('network down');
  });

  it('wraps a non-Error rejection in an Error carrying its string form', async () => {
    mockUseSelfCustodialWallet.mockReturnValue({ sdk: mockSdk });
    mockGetWalletInfo.mockRejectedValue('plain failure');
    mockGetLightningAddress.mockResolvedValue(undefined);

    const { result } = await renderHook(() => useSelfCustodialAccountInfo());

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.error).toBeInstanceOf(Error);
    expect(result.current.error?.message).toBe('plain failure');
  });

  it('calls both bridge reads with the wallet sdk', async () => {
    mockUseSelfCustodialWallet.mockReturnValue({ sdk: mockSdk });
    mockGetWalletInfo.mockResolvedValue({ identityPubkey: 'pubkey-3' });
    mockGetLightningAddress.mockResolvedValue(undefined);

    const { result } = await renderHook(() => useSelfCustodialAccountInfo());

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(mockGetWalletInfo).toHaveBeenCalledWith(mockSdk);
    expect(mockGetLightningAddress).toHaveBeenCalledWith(mockSdk);
    expect(result.current.lightningAddress).toBeNull();
  });

  describe('a load that settles after the sdk changed', () => {
    const sdkA = { id: 'sdk-A' };
    const sdkB = { id: 'sdk-B' };

    const renderSwitchingSdk = async () => {
      mockUseSelfCustodialWallet.mockReturnValue({ sdk: sdkA });
      const hook = await renderHook(() => useSelfCustodialAccountInfo());
      mockUseSelfCustodialWallet.mockReturnValue({ sdk: sdkB });
      await hook.rerender(undefined);
      return hook;
    };

    it('ignores a successful load for the previous sdk once the current one has loaded', async () => {
      let resolveA: (value: { identityPubkey: string }) => void = () => {};
      mockGetWalletInfo.mockImplementation((sdk: unknown) =>
        sdk === sdkA
          ? new Promise((resolve) => {
              resolveA = resolve;
            })
          : Promise.resolve({ identityPubkey: 'b' }),
      );
      mockGetLightningAddress.mockImplementation((sdk: unknown) =>
        Promise.resolve({
          lightningAddress: sdk === sdkA ? 'a@spark.tips' : 'b@spark.tips',
        }),
      );

      const { result } = await renderSwitchingSdk();
      await waitFor(() => expect(result.current.identityPubkey).toBe('b'));

      await act(async () => {
        resolveA({ identityPubkey: 'a' });
        await new Promise<void>((r) => {
          setImmediate(r);
        });
      });

      expect(result.current.identityPubkey).toBe('b');
      expect(result.current.lightningAddress).toBe('b@spark.tips');
      expect(result.current.error).toBeNull();
      expect(result.current.loading).toBe(false);
    });

    it('ignores a failed load for the previous sdk once the current one has loaded', async () => {
      let rejectA: (reason: Error) => void = () => {};
      mockGetWalletInfo.mockImplementation((sdk: unknown) =>
        sdk === sdkA
          ? new Promise((_resolve, reject) => {
              rejectA = reject;
            })
          : Promise.resolve({ identityPubkey: 'b' }),
      );
      mockGetLightningAddress.mockResolvedValue(undefined);

      const { result } = await renderSwitchingSdk();
      await waitFor(() => expect(result.current.identityPubkey).toBe('b'));

      await act(async () => {
        rejectA(new Error('late failure'));
        await new Promise<void>((r) => {
          setImmediate(r);
        });
      });

      expect(result.current.identityPubkey).toBe('b');
      expect(result.current.error).toBeNull();
      expect(result.current.loading).toBe(false);
    });
  });
});
