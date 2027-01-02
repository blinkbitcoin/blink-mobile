import { WalletCurrency } from '@app/graphql/generated';
import { Invoice } from '@app/screens/receive-bitcoin-screen/payment/index.types';
import { usePaymentRequest } from '@app/self-custodial/hooks/use-payment-request';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { flushEffects } from '../../../__tests__/helpers/flush-effects';
import {
  applyPaymentRequestDefaults,
  btcAmount,
  btcWallet,
  mockSdk,
  usdWallet,
} from '../../../__tests__/helpers/self-custodial-payment-request';

const mockReceiveLightning = jest.fn();
const mockReceiveOnchain = jest.fn();
const mockSelfCustodialWallet = jest.fn();
const mockActiveWallet = jest.fn();
const mockConvertMoneyAmount = jest.fn();
const mockRecordError = jest.fn();
const mockAddPendingAutoConvert = jest.fn();
const mockFetchAutoConvertMinSats = jest.fn();
const mockUseReceiveAssetMode = jest.fn();
const mockLightningAddressGated = jest.fn();
const mockPendingDeposits = jest.fn();
const mockFormatMoneyAmount = jest.fn();
const mockLoadIssuedOnchainAddress = jest.fn();
const mockSaveIssuedOnchainAddress = jest.fn();

jest.mock('@app/self-custodial/bridge', () => ({
  createReceiveLightning: () => mockReceiveLightning,
  createReceiveOnchain: () => mockReceiveOnchain,
}));

jest.mock('@react-native-firebase/crashlytics', () =>
  jest.requireActual('@mocks/firebase-modular').fromNamespaced('getCrashlytics', {
    __esModule: true,
    default: () => ({ recordError: mockRecordError, log: jest.fn() }),
  }),
);

jest.mock('@app/self-custodial/auto-convert', () => ({
  addPendingAutoConvert: (...args: unknown[]) => mockAddPendingAutoConvert(...args),
  fetchAutoConvertMinSats: (...args: unknown[]) => mockFetchAutoConvertMinSats(...args),
  ReceiveAssetMode: { Bitcoin: 'bitcoin', Dollar: 'dollar' },
}));

jest.mock('@app/self-custodial/hooks/use-receive-asset-mode', () => ({
  useReceiveAssetMode: () => mockUseReceiveAssetMode(),
}));

jest.mock('@app/self-custodial/hooks/use-lightning-address-gate', () => ({
  useLightningAddressGated: () => mockLightningAddressGated(),
}));

// The real hook subscribes to navigation focus, which a bare renderHook has no
// container for; the receive screen it feeds is always inside one.
jest.mock('@app/self-custodial/hooks/use-pending-deposits', () => ({
  usePendingDeposits: () => mockPendingDeposits(),
}));

jest.mock('@app/self-custodial/providers/wallet', () => ({
  useSelfCustodialWallet: () => ({
    connectedAccountId: 'sc-account-1',
    ...mockSelfCustodialWallet(),
  }),
}));

jest.mock('@app/hooks/use-active-wallet', () => ({
  useActiveWallet: () => mockActiveWallet(),
}));

jest.mock('@app/hooks/use-price-conversion', () => ({
  usePriceConversion: () => ({ convertMoneyAmount: mockConvertMoneyAmount }),
}));

jest.mock('@app/hooks/use-display-currency', () => ({
  useDisplayCurrency: () => ({ formatMoneyAmount: mockFormatMoneyAmount }),
}));

jest.mock('@app/hooks/use-account-registry', () => ({
  useAccountRegistry: () => ({
    activeAccount: { id: 'sc-account-1', type: 'self-custodial' },
  }),
}));

jest.mock('@app/self-custodial/storage/onchain-address', () => ({
  ...jest.requireActual('@app/self-custodial/storage/onchain-address'),
  /** The hook reads through `readIssuedOnchainAddress`; a spec sets the record (or a
   *  read failure, by rejecting) on the load mock. */
  readIssuedOnchainAddress: async (...args: unknown[]) => {
    try {
      return { ok: true, issued: await mockLoadIssuedOnchainAddress(...args) };
    } catch {
      return { ok: false };
    }
  },
  saveIssuedOnchainAddress: (...args: unknown[]) => mockSaveIssuedOnchainAddress(...args),
}));

describe('usePaymentRequest', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockLoadIssuedOnchainAddress.mockResolvedValue(null);
    mockSaveIssuedOnchainAddress.mockResolvedValue(true);
    applyPaymentRequestDefaults({
      receiveLightning: mockReceiveLightning,
      receiveOnchain: mockReceiveOnchain,
      selfCustodialWallet: mockSelfCustodialWallet,
      activeWallet: mockActiveWallet,
      convertMoneyAmount: mockConvertMoneyAmount,
      addPendingAutoConvert: mockAddPendingAutoConvert,
      fetchAutoConvertMinSats: mockFetchAutoConvertMinSats,
      useReceiveAssetMode: mockUseReceiveAssetMode,
      lightningAddressGated: mockLightningAddressGated,
      pendingDeposits: mockPendingDeposits,
      formatMoneyAmount: mockFormatMoneyAmount,
    });
  });

  it('returns null when sdk is unavailable', async () => {
    mockSelfCustodialWallet.mockReturnValue({
      sdk: undefined,
      lastReceivedPaymentId: null,
      allTransactions: [],
    });

    const { result } = await renderHook(() => usePaymentRequest());

    expect(result.current).toBeNull();
  });

  it('returns null when btcWallet is missing', async () => {
    mockActiveWallet.mockReturnValue({ wallets: [] });

    const { result } = await renderHook(() => usePaymentRequest());

    expect(result.current).toBeNull();
    await flushEffects();
  });

  it('generates Lightning invoice on mount', async () => {
    const { result } = await renderHook(() => usePaymentRequest());

    await waitFor(() => {
      expect(result.current?.state).toBe('Created');
    });

    expect(mockReceiveLightning).toHaveBeenCalledTimes(1);
  });

  /**
   * On the commit that switches accounts the provider still hands over the previous
   * account's connection. An invoice asked for then would be that wallet's, shown for the
   * new account and, in Dollar mode, queued for conversion as if it were the new one's.
   */
  describe('the commit where the account switches', () => {
    const dollarMode = () =>
      mockUseReceiveAssetMode.mockReturnValue({
        assetMode: 'dollar',
        setAssetMode: jest.fn(),
        isToggleDisabled: false,
        loading: false,
      });
    const connectionOf = (connectedAccountId: string) =>
      mockSelfCustodialWallet.mockReturnValue({
        sdk: mockSdk,
        connectedAccountId,
        lastReceivedPaymentId: null,
        allTransactions: [],
      });

    it("asks the previous account's connection for no invoice", async () => {
      dollarMode();
      connectionOf('sc-account-0');

      const { result } = await renderHook(() => usePaymentRequest());
      await flushEffects();

      expect(mockReceiveLightning).not.toHaveBeenCalled();
      expect(mockAddPendingAutoConvert).not.toHaveBeenCalled();
      expect(result.current?.state).not.toBe('Created');
    });

    it('asks for the invoice once the connection catches up', async () => {
      dollarMode();
      connectionOf('sc-account-0');

      const { result, rerender } = await renderHook(() => usePaymentRequest());
      await flushEffects();
      expect(mockReceiveLightning).not.toHaveBeenCalled();

      connectionOf('sc-account-1');
      await rerender({});

      await waitFor(() => {
        expect(result.current?.state).toBe('Created');
      });
      expect(mockReceiveLightning).toHaveBeenCalledTimes(1);
      expect(mockAddPendingAutoConvert).toHaveBeenCalledTimes(1);
    });
  });

  it('returns wallet IDs', async () => {
    const { result } = await renderHook(() => usePaymentRequest());

    await waitFor(() => {
      expect(result.current?.state).toBe('Created');
    });

    expect(result.current?.btcWalletId).toBe('btc-w1');
    expect(result.current?.usdWalletId).toBe('usd-w1');
  });

  it('sets error state when receive fails', async () => {
    mockReceiveLightning.mockResolvedValue({ errors: [{ message: 'fail' }] });

    const { result } = await renderHook(() => usePaymentRequest());

    await waitFor(() => {
      expect(result.current?.state).toBe('Error');
    });
  });

  it('sets error state when the receive adapter throws', async () => {
    mockReceiveLightning.mockRejectedValue(new Error('network down'));

    const { result } = await renderHook(() => usePaymentRequest());

    await waitFor(() => {
      expect(result.current?.state).toBe('Error');
    });
  });

  it('records the rejection to crashlytics when the receive adapter throws', async () => {
    mockReceiveLightning.mockRejectedValue(new Error('invoice generation boom'));

    const { result } = await renderHook(() => usePaymentRequest());

    await waitFor(() => {
      expect(result.current?.state).toBe('Error');
    });

    expect(mockRecordError).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'invoice generation boom' }),
    );
  });

  it('records the silent failure to crashlytics when the adapter resolves without an invoice', async () => {
    mockReceiveLightning.mockResolvedValue({} as unknown as { invoice: string });

    const { result } = await renderHook(() => usePaymentRequest());

    await waitFor(() => {
      expect(result.current?.state).toBe('Error');
    });

    expect(mockRecordError).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'Self-custodial invoice adapter returned no invoice field',
      }),
    );
  });

  it('records the silent failure to crashlytics when the adapter resolves with an empty invoice string', async () => {
    mockReceiveLightning.mockResolvedValue({ invoice: '' });

    const { result } = await renderHook(() => usePaymentRequest());

    await waitFor(() => {
      expect(result.current?.state).toBe('Error');
    });

    expect(mockRecordError).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'Self-custodial invoice adapter returned no invoice field',
      }),
    );
  });

  it('does not call the receive adapter while active wallet is not ready', async () => {
    mockActiveWallet.mockReturnValue({
      wallets: [btcWallet, usdWallet],
      isReady: false,
    });

    await renderHook(() => usePaymentRequest());

    expect(mockReceiveLightning).not.toHaveBeenCalled();
    await flushEffects();
  });

  it('generates on-chain address on mount', async () => {
    const { result } = await renderHook(() => usePaymentRequest());

    await waitFor(() => {
      expect(result.current?.onchainAddress).toBe('bc1qtest...');
    });
  });

  it('getFullUriFn returns raw lightning invoice without `lightning:` prefix even when prefix is requested', async () => {
    const { result } = await renderHook(() => usePaymentRequest());

    await waitFor(() => {
      expect(result.current?.state).toBe('Created');
    });

    const uri = result.current?.pr?.info?.data?.getFullUriFn({
      prefix: true,
      uppercase: false,
    });
    expect(uri).toBe('lnbc1test...');
  });

  it('getFullUriFn returns raw invoice without prefix', async () => {
    const { result } = await renderHook(() => usePaymentRequest());

    await waitFor(() => {
      expect(result.current?.state).toBe('Created');
    });

    const uri = result.current?.pr?.info?.data?.getFullUriFn({
      prefix: false,
      uppercase: false,
    });
    expect(uri).toBe('lnbc1test...');
  });

  it('getFullUriFn returns uppercased invoice when requested', async () => {
    const { result } = await renderHook(() => usePaymentRequest());

    await waitFor(() => {
      expect(result.current?.state).toBe('Created');
    });

    const uri = result.current?.pr?.info?.data?.getFullUriFn({ uppercase: true });
    expect(uri).toBe('LNBC1TEST...');
  });

  it('getCopyableInvoiceFn returns payment request', async () => {
    const { result } = await renderHook(() => usePaymentRequest());

    await waitFor(() => {
      expect(result.current?.state).toBe('Created');
    });

    const invoice = result.current?.pr?.info?.data?.getCopyableInvoiceFn();
    expect(invoice).toBe('lnbc1test...');
  });

  it('keeps serving the Lightning invoice when switched to PayCode without a lightning address', async () => {
    const { result } = await renderHook(() => usePaymentRequest());
    await waitFor(() => {
      expect(result.current?.state).toBe('Created');
    });

    await act(() => {
      result.current?.setType(Invoice.PayCode);
    });

    expect(result.current?.type).toBe(Invoice.PayCode);
    expect(result.current?.info?.data?.invoiceType).toBe(Invoice.PayCode);
    expect(result.current?.info?.data?.getCopyableInvoiceFn()).toBe('lnbc1test...');
    expect(mockReceiveLightning).toHaveBeenCalledTimes(1);
  });

  it('setMemo updates memo from memoChangeText', async () => {
    const { result } = await renderHook(() => usePaymentRequest());

    await waitFor(() => {
      expect(result.current?.state).toBe('Created');
    });

    await act(() => {
      result.current?.setMemoChangeText('test memo');
    });

    await act(() => {
      result.current?.setMemo();
    });

    expect(result.current?.memo).toBe('test memo');
    await flushEffects();
  });

  it('setAmount updates unitOfAccountAmount', async () => {
    const { result } = await renderHook(() => usePaymentRequest());

    await waitFor(() => {
      expect(result.current?.state).toBe('Created');
    });

    await act(() => {
      result.current?.setAmount({
        amount: 5000,
        currency: WalletCurrency.Btc,
        currencyCode: 'BTC',
      });
    });

    expect(result.current?.unitOfAccountAmount?.amount).toBe(5000);
    await flushEffects();
  });

  it('transitions to Paid when a new payment arrives after invoice creation', async () => {
    const { result, rerender } = await renderHook(() => usePaymentRequest());

    await waitFor(() => {
      expect(result.current?.state).toBe('Created');
    });
    expect(mockReceiveLightning).toHaveBeenCalledTimes(1);

    mockSelfCustodialWallet.mockReturnValue({
      sdk: mockSdk,
      lastReceivedPaymentId: 'payment-abc-123',
      allTransactions: [],
    });
    await rerender({});

    await waitFor(() => {
      expect(result.current?.state).toBe('Paid');
    });
  });

  it('does not trigger Paid on re-entry when payment ID matches baseline', async () => {
    mockSelfCustodialWallet.mockReturnValue({
      sdk: mockSdk,
      lastReceivedPaymentId: 'payment-already-seen',
      allTransactions: [],
    });

    const { result } = await renderHook(() => usePaymentRequest());

    await waitFor(() => {
      expect(result.current?.state).toBe('Created');
    });

    expect(result.current?.state).toBe('Created');
  });

  it('full cycle: create → paid → re-enter → new invoice without re-triggering', async () => {
    const { result, rerender, unmount } = await renderHook(() => usePaymentRequest());

    await waitFor(() => {
      expect(result.current?.state).toBe('Created');
    });

    mockSelfCustodialWallet.mockReturnValue({
      sdk: mockSdk,
      lastReceivedPaymentId: 'payment-first',
      allTransactions: [],
    });
    await rerender({});

    await waitFor(() => {
      expect(result.current?.state).toBe('Paid');
    });

    await unmount();

    mockSelfCustodialWallet.mockReturnValue({
      sdk: mockSdk,
      lastReceivedPaymentId: 'payment-first',
      allTransactions: [],
    });
    mockReceiveLightning.mockResolvedValue({ invoice: 'lnbc1second...' });

    const { result: result2 } = await renderHook(() => usePaymentRequest());

    await waitFor(() => {
      expect(result2.current?.state).toBe('Created');
    });

    expect(result2.current?.state).toBe('Created');
  });

  it('has correct self-custodial-specific defaults', async () => {
    const { result } = await renderHook(() => usePaymentRequest());

    await waitFor(() => {
      expect(result.current?.state).toBe('Created');
    });

    expect(result.current?.canSetAmount).toBe(true);
    expect(result.current?.canSetMemo).toBe(true);
    expect(result.current?.canUsePaycode).toBe(false);
    expect(result.current?.canSetExpirationTime).toBe(false);
    expect(result.current?.feesInformation).toBeUndefined();
    expect(result.current?.lnAddressHostname).toBe('');
  });

  it('getOnchainFullUriFn returns bitcoin URI with address', async () => {
    const { result } = await renderHook(() => usePaymentRequest());

    await waitFor(() => {
      expect(result.current?.onchainAddress).toBe('bc1qtest...');
    });

    const uri = result.current?.getOnchainFullUriFn?.({
      prefix: true,
      uppercase: false,
    });
    expect(uri).toBe('bitcoin:bc1qtest...');
  });

  describe('onchain adapter rejection (regression)', () => {
    it('does not crash the hook when createReceiveOnchain rejects', async () => {
      mockReceiveOnchain.mockRejectedValueOnce(new Error('onchain receive boom'));
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

      const { result } = await renderHook(() => usePaymentRequest());

      await waitFor(() => {
        expect(result.current).not.toBeNull();
      });
      expect(result.current?.onchainAddress).toBeUndefined();
      consoleSpy.mockRestore();
    });

    it('does not surface an unhandled rejection when the SDK adapter throws', async () => {
      const onUnhandled = jest.fn();
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
      process.on('unhandledRejection', onUnhandled);

      mockReceiveOnchain.mockRejectedValueOnce(new Error('onchain rejected'));
      await renderHook(() => usePaymentRequest());
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 0);
      });
      process.off('unhandledRejection', onUnhandled);
      consoleSpy.mockRestore();

      expect(onUnhandled).not.toHaveBeenCalled();
    });

    it('retries the onchain address when the SDK identity changes (reconnect)', async () => {
      mockReceiveOnchain
        .mockResolvedValueOnce({ address: 'bc1qfirst...' })
        .mockResolvedValueOnce({ address: 'bc1qsecond...' });

      const { result, rerender } = await renderHook(() => usePaymentRequest());

      await waitFor(() => {
        expect(result.current?.onchainAddress).toBe('bc1qfirst...');
      });

      mockSelfCustodialWallet.mockReturnValue({
        sdk: { id: 'different-sdk' },
        lastReceivedPaymentId: null,
        allTransactions: [],
      });

      await rerender({});

      await waitFor(() => {
        expect(result.current?.onchainAddress).toBe('bc1qsecond...');
      });

      // A reconnect alone must not rotate — the address is only stale once used.
      expect(mockReceiveOnchain).toHaveBeenLastCalledWith({ newAddress: false });
    });
  });

  describe('Dollar-mode auto-convert integration', () => {
    it('persists a pending auto-convert record when the invoice is flagged Dollar', async () => {
      mockUseReceiveAssetMode.mockReturnValue({
        assetMode: 'dollar',
        setAssetMode: jest.fn(),
        isToggleDisabled: false,
      });
      mockReceiveLightning.mockResolvedValue({ invoice: 'lnbc1dollar...' });

      const { result } = await renderHook(() => usePaymentRequest());

      await waitFor(() => {
        expect(result.current?.state).toBe('Created');
      });

      expect(mockAddPendingAutoConvert).toHaveBeenCalledTimes(1);
      const record = mockAddPendingAutoConvert.mock.calls[0][0];
      expect(record.paymentRequest).toBe('lnbc1dollar...');
      expect(record.attempts).toBe(0);
      expect(record.lastAttemptAtMs).toBeUndefined();
      expect(typeof record.createdAtMs).toBe('number');
    });

    it('does NOT create a pending auto-convert record when invoice is in Bitcoin mode', async () => {
      const { result } = await renderHook(() => usePaymentRequest());

      await waitFor(() => {
        expect(result.current?.state).toBe('Created');
      });

      expect(mockAddPendingAutoConvert).not.toHaveBeenCalled();
    });
  });

  describe('auto-convert minimum warning flags', () => {
    it('exposes shouldShowAutoConvertMinWarning=true when amount is below the pool minimum', async () => {
      mockUseReceiveAssetMode.mockReturnValue({
        assetMode: 'dollar',
        setAssetMode: jest.fn(),
        isToggleDisabled: false,
      });
      mockFetchAutoConvertMinSats.mockResolvedValue(1000);

      const { result } = await renderHook(() => usePaymentRequest());

      await waitFor(() => {
        expect(result.current?.autoConvertMinSats).toBe(1000);
      });

      await act(() => {
        result.current?.setAmount({
          amount: 500,
          currency: WalletCurrency.Btc,
          currencyCode: 'BTC',
        });
      });

      await waitFor(() => {
        expect(result.current?.shouldShowAutoConvertMinWarning).toBe(true);
      });
    });

    it('exposes shouldShowAutoConvertMinWarning=false in Bitcoin mode', async () => {
      mockFetchAutoConvertMinSats.mockResolvedValue(1000);

      const { result } = await renderHook(() => usePaymentRequest());

      await waitFor(() => {
        expect(result.current?.autoConvertMinSats).toBe(1000);
      });

      expect(result.current?.shouldShowAutoConvertMinWarning).toBe(false);
    });

    it('exposes shouldShowAutoConvertMinWarning=false in Dollar mode when no amount is entered', async () => {
      mockUseReceiveAssetMode.mockReturnValue({
        assetMode: 'dollar',
        setAssetMode: jest.fn(),
        isToggleDisabled: false,
      });
      mockFetchAutoConvertMinSats.mockResolvedValue(1000);

      const { result } = await renderHook(() => usePaymentRequest());

      await waitFor(() => {
        expect(result.current?.autoConvertMinSats).toBe(1000);
      });

      expect(result.current?.shouldShowAutoConvertMinWarning).toBe(false);
    });

    it('exposes the formatted fiat equivalent of the pool minimum', async () => {
      mockFetchAutoConvertMinSats.mockResolvedValue(1000);

      const { result } = await renderHook(() => usePaymentRequest());

      await waitFor(() => {
        expect(result.current?.autoConvertMinFiat).toBe('$1000');
      });
    });

    it('hides the warning when the entered amount is cleared back to zero', async () => {
      mockUseReceiveAssetMode.mockReturnValue({
        assetMode: 'dollar',
        setAssetMode: jest.fn(),
        isToggleDisabled: false,
      });
      mockFetchAutoConvertMinSats.mockResolvedValue(1000);
      const { result } = await renderHook(() => usePaymentRequest());
      await waitFor(() => expect(result.current?.autoConvertMinSats).toBe(1000));

      await act(() => result.current?.setAmount(btcAmount(500)));
      await waitFor(() => expect(result.current?.shouldShowAutoConvertMinWarning).toBe(true));

      await act(() => result.current?.setAmount(btcAmount(0)));
      await waitFor(() => expect(result.current?.shouldShowAutoConvertMinWarning).toBe(false));
    });

    it('hides the warning when the entered amount is at or above the pool minimum', async () => {
      mockUseReceiveAssetMode.mockReturnValue({
        assetMode: 'dollar',
        setAssetMode: jest.fn(),
        isToggleDisabled: false,
      });
      mockFetchAutoConvertMinSats.mockResolvedValue(1000);
      const { result } = await renderHook(() => usePaymentRequest());
      await waitFor(() => expect(result.current?.autoConvertMinSats).toBe(1000));

      await act(() => result.current?.setAmount(btcAmount(1000)));
      await waitFor(() => expect(result.current?.shouldShowAutoConvertMinWarning).toBe(false));
    });
  });

  describe('asset toggle state from useReceiveAssetMode', () => {
    it('surfaces the toggle-disabled state', async () => {
      mockUseReceiveAssetMode.mockReturnValue({
        assetMode: 'dollar',
        setAssetMode: jest.fn(),
        isToggleDisabled: true,
        loading: false,
      });

      const { result } = await renderHook(() => usePaymentRequest());

      await waitFor(() => {
        expect(result.current?.state).toBe('Created');
      });

      expect(result.current?.isAssetToggleDisabled).toBe(true);
    });
  });

  describe('defers invoice generation while settings are loading', () => {
    it('does not call the receive adapter while useReceiveAssetMode reports loading', async () => {
      mockUseReceiveAssetMode.mockReturnValue({
        assetMode: 'bitcoin',
        setAssetMode: jest.fn(),
        isToggleDisabled: false,
        loading: true,
      });

      await renderHook(() => usePaymentRequest());

      // Give any pending microtasks a chance to flush (inside act()).
      await flushEffects();

      expect(mockReceiveLightning).not.toHaveBeenCalled();
      expect(mockAddPendingAutoConvert).not.toHaveBeenCalled();
    });

    it('generates the invoice once loading flips to false', async () => {
      mockUseReceiveAssetMode.mockReturnValue({
        assetMode: 'dollar',
        setAssetMode: jest.fn(),
        isToggleDisabled: true,
        loading: true,
      });

      const { rerender } = await renderHook(() => usePaymentRequest());

      await flushEffects();
      expect(mockReceiveLightning).not.toHaveBeenCalled();
      expect(mockAddPendingAutoConvert).not.toHaveBeenCalled();

      mockUseReceiveAssetMode.mockReturnValue({
        assetMode: 'dollar',
        setAssetMode: jest.fn(),
        isToggleDisabled: true,
        loading: false,
      });
      await rerender({});

      await waitFor(() => {
        expect(mockReceiveLightning).toHaveBeenCalled();
      });
      expect(mockAddPendingAutoConvert).toHaveBeenCalled();
      await flushEffects();
    });
  });

  describe('in-flight guard', () => {
    it('does not fire a second SDK call while a Lightning generation is in flight', async () => {
      let resolveInFlight: ((value: { invoice: string }) => void) | undefined;
      const inFlightPromise = new Promise<{ invoice: string }>((resolve) => {
        resolveInFlight = resolve;
      });
      mockReceiveLightning.mockReturnValueOnce(inFlightPromise);

      const { result } = await renderHook(() => usePaymentRequest());

      await waitFor(() => {
        expect(result.current?.state).toBe('Loading');
      });
      expect(mockReceiveLightning).toHaveBeenCalledTimes(1);

      await act(async () => {
        await result.current?.regenerateInvoice();
      });

      expect(mockReceiveLightning).toHaveBeenCalledTimes(1);

      await act(async () => {
        resolveInFlight?.({ invoice: 'lnbc1test...' });
      });

      await waitFor(() => {
        expect(result.current?.state).toBe('Created');
      });
      expect(mockReceiveLightning).toHaveBeenCalledTimes(1);
    });
  });
});

describe('usePaymentRequest — address errors, late limits and no-op setters', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockLoadIssuedOnchainAddress.mockResolvedValue(null);
    mockSaveIssuedOnchainAddress.mockResolvedValue(undefined);
    applyPaymentRequestDefaults({
      receiveLightning: mockReceiveLightning,
      receiveOnchain: mockReceiveOnchain,
      selfCustodialWallet: mockSelfCustodialWallet,
      activeWallet: mockActiveWallet,
      convertMoneyAmount: mockConvertMoneyAmount,
      addPendingAutoConvert: mockAddPendingAutoConvert,
      fetchAutoConvertMinSats: mockFetchAutoConvertMinSats,
      useReceiveAssetMode: mockUseReceiveAssetMode,
      lightningAddressGated: mockLightningAddressGated,
      pendingDeposits: mockPendingDeposits,
      formatMoneyAmount: mockFormatMoneyAmount,
    });
  });

  it('records an empty error list when the on-chain adapter returns neither address nor errors', async () => {
    mockReceiveOnchain.mockResolvedValue({});

    const { result } = await renderHook(() => usePaymentRequest());

    await waitFor(() => {
      expect(mockRecordError).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'Self-custodial onchain address request returned no address: []',
        }),
      );
    });
    expect(result.current?.onchainAddress).toBeUndefined();
    expect(mockSaveIssuedOnchainAddress).not.toHaveBeenCalled();
  });

  it("records the adapter's errors when the on-chain adapter returns no address", async () => {
    mockReceiveOnchain.mockResolvedValue({ errors: [{ message: 'no utxo service' }] });

    await renderHook(() => usePaymentRequest());

    await waitFor(() => {
      expect(mockRecordError).toHaveBeenCalledWith(
        expect.objectContaining({
          message:
            'Self-custodial onchain address request returned no address: [{"message":"no utxo service"}]',
        }),
      );
    });
  });

  it('ignores an auto-convert minimum that resolves after the SDK was replaced', async () => {
    let resolveFirst: (sats: number) => void = () => {};
    mockFetchAutoConvertMinSats
      .mockReturnValueOnce(
        new Promise<number>((resolve) => {
          resolveFirst = resolve;
        }),
      )
      .mockResolvedValueOnce(2_000);
    const otherSdk = { id: 'other-sdk' };

    const { result, rerender } = await renderHook(() => usePaymentRequest());
    await flushEffects();

    mockSelfCustodialWallet.mockReturnValue({
      sdk: otherSdk,
      lastReceivedPaymentId: null,
      allTransactions: [],
    });
    await rerender({});
    await waitFor(() => {
      expect(result.current?.autoConvertMinSats).toBe(2_000);
    });

    await act(async () => {
      resolveFirst(99_999);
    });

    expect(mockFetchAutoConvertMinSats).toHaveBeenNthCalledWith(1, mockSdk);
    expect(mockFetchAutoConvertMinSats).toHaveBeenNthCalledWith(2, otherSdk);
    expect(result.current?.autoConvertMinSats).toBe(2_000);
  });

  it('exposes setExpirationTime as a no-op since self-custodial invoices have no expiry control', async () => {
    const { result } = await renderHook(() => usePaymentRequest());
    await waitFor(() => {
      expect(result.current?.state).toBe('Created');
    });

    await act(() => {
      expect(result.current?.setExpirationTime(60)).toBeUndefined();
    });

    expect(result.current?.state).toBe('Created');
    expect(result.current?.expirationTime).toBe(0);
    expect(result.current?.expiresInSeconds).toBeNull();
    expect(mockReceiveLightning).toHaveBeenCalledTimes(1);
  });
});
