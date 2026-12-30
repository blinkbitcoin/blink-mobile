import { useNfcReceive } from '@app/screens/receive-bitcoin-screen/hooks/use-nfc-receive';
import {
  Invoice,
  PaymentRequestState,
} from '@app/screens/receive-bitcoin-screen/payment/index.types';
import type { MoneyAmount, WalletOrDisplayCurrency } from '@app/types/amounts';
import { act, renderHook, waitFor } from '@testing-library/react-native';

const mockIsSupported = jest.fn();
jest.mock('react-native-nfc-manager', () => ({
  isSupported: () => mockIsSupported(),
}));

const defaultParams = {
  requestType: Invoice.Lightning,
  requestState: PaymentRequestState.Created,
  hasSettlementAmount: true,
  handleSetAmount: jest.fn(),
  isOnChainPage: false,
};

describe('useNfcReceive', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockIsSupported.mockResolvedValue(true);
  });

  it('detects NFC support on mount', async () => {
    const { result } = await renderHook(() => useNfcReceive(defaultParams));

    await waitFor(() => {
      expect(result.current.showNfcButton).toBe(true);
    });
  });

  it('hides NFC button when device does not support NFC', async () => {
    mockIsSupported.mockResolvedValue(false);

    const { result } = await renderHook(() => useNfcReceive(defaultParams));

    // nfcSupported starts false, resolving false causes no re-render
    expect(result.current.showNfcButton).toBe(false);
  });

  it('hides NFC button when on onchain page', async () => {
    const { result } = await renderHook(() =>
      useNfcReceive({ ...defaultParams, isOnChainPage: true }),
    );

    await waitFor(() => {
      expect(mockIsSupported).toHaveBeenCalled();
    });

    expect(result.current.showNfcButton).toBe(false);
  });

  it('hides NFC button when request state is not Created', async () => {
    const { result } = await renderHook(() =>
      useNfcReceive({ ...defaultParams, requestState: PaymentRequestState.Loading }),
    );

    await waitFor(() => {
      expect(mockIsSupported).toHaveBeenCalled();
    });

    expect(result.current.showNfcButton).toBe(false);
  });

  it('shows NFC button for PayCode type', async () => {
    const { result } = await renderHook(() =>
      useNfcReceive({ ...defaultParams, requestType: Invoice.PayCode }),
    );

    await waitFor(() => {
      expect(result.current.showNfcButton).toBe(true);
    });
  });

  it('hides NFC button for OnChain type', async () => {
    const { result } = await renderHook(() =>
      useNfcReceive({ ...defaultParams, requestType: Invoice.OnChain }),
    );

    await waitFor(() => {
      expect(mockIsSupported).toHaveBeenCalled();
    });

    expect(result.current.showNfcButton).toBe(false);
  });

  it('opens amount modal when pressing NFC without settlement amount', async () => {
    const { result } = await renderHook(() =>
      useNfcReceive({ ...defaultParams, hasSettlementAmount: false }),
    );

    await waitFor(() => {
      expect(mockIsSupported).toHaveBeenCalled();
    });

    await act(() => {
      result.current.onNfcPress();
    });

    expect(result.current.isNfcAmountModalOpen).toBe(true);
    expect(result.current.displayReceiveNfc).toBe(false);
  });

  it('shows NFC receive directly when pressing with settlement amount', async () => {
    const { result } = await renderHook(() => useNfcReceive(defaultParams));

    await waitFor(() => {
      expect(result.current.showNfcButton).toBe(true);
    });

    await act(() => {
      result.current.onNfcPress();
    });

    expect(result.current.displayReceiveNfc).toBe(true);
    expect(result.current.isNfcAmountModalOpen).toBe(false);
  });

  it('closes NFC amount modal', async () => {
    const { result } = await renderHook(() =>
      useNfcReceive({ ...defaultParams, hasSettlementAmount: false }),
    );

    await waitFor(() => {
      expect(mockIsSupported).toHaveBeenCalled();
    });

    await act(() => {
      result.current.onNfcPress();
    });

    expect(result.current.isNfcAmountModalOpen).toBe(true);

    await act(() => {
      result.current.closeNfcAmountModal();
    });

    expect(result.current.isNfcAmountModalOpen).toBe(false);
  });

  it('handleNfcAmountSet calls handleSetAmount and closes modal', async () => {
    const handleSetAmount = jest.fn();
    const { result } = await renderHook(() =>
      useNfcReceive({ ...defaultParams, hasSettlementAmount: false, handleSetAmount }),
    );

    await waitFor(() => {
      expect(mockIsSupported).toHaveBeenCalled();
    });

    await act(() => {
      result.current.onNfcPress();
    });

    const amount: MoneyAmount<WalletOrDisplayCurrency> = {
      amount: 1000,
      currency: 'BTC',
      currencyCode: 'BTC',
    };

    await act(() => {
      result.current.handleNfcAmountSet(amount);
    });

    expect(handleSetAmount).toHaveBeenCalledWith(amount);
    expect(result.current.isNfcAmountModalOpen).toBe(false);
  });

  it('handles NFC support check failure gracefully', async () => {
    mockIsSupported.mockRejectedValue(new Error('NFC error'));

    const { result } = await renderHook(() => useNfcReceive(defaultParams));

    // catch sets nfcSupported to false (already the default), no re-render
    expect(result.current.showNfcButton).toBe(false);
  });

  it('initializes with displayReceiveNfc false', async () => {
    mockIsSupported.mockResolvedValue(false);
    const { result } = await renderHook(() => useNfcReceive(defaultParams));

    expect(result.current.displayReceiveNfc).toBe(false);
  });

  it('setDisplayReceiveNfc updates state', async () => {
    const { result } = await renderHook(() => useNfcReceive(defaultParams));

    await waitFor(() => {
      expect(result.current.showNfcButton).toBe(true);
    });

    await act(() => {
      result.current.setDisplayReceiveNfc(true);
    });

    expect(result.current.displayReceiveNfc).toBe(true);

    await act(() => {
      result.current.setDisplayReceiveNfc(false);
    });

    expect(result.current.displayReceiveNfc).toBe(false);
  });

  describe('after an amount is set from the NFC amount modal', () => {
    const amount: MoneyAmount<WalletOrDisplayCurrency> = {
      amount: 500,
      currency: 'BTC',
      currencyCode: 'BTC',
    };

    type Props = {
      requestType: (typeof Invoice)[keyof typeof Invoice];
      requestState: (typeof PaymentRequestState)[keyof typeof PaymentRequestState];
    };

    const renderPending = async (initialProps: Props) => {
      const rendered = await renderHook(
        (props: Props) => useNfcReceive({ ...defaultParams, hasSettlementAmount: false, ...props }),
        { initialProps },
      );
      await act(() => {
        rendered.result.current.handleNfcAmountSet(amount);
      });
      return rendered;
    };

    it('opens NFC receive once the new lightning invoice is created', async () => {
      const { result, rerender } = await renderPending({
        requestType: Invoice.Lightning,
        requestState: PaymentRequestState.Created,
      });
      await waitFor(() => expect(mockIsSupported).toHaveBeenCalled());

      expect(result.current.displayReceiveNfc).toBe(false);

      await rerender({
        requestType: Invoice.Lightning,
        requestState: PaymentRequestState.Loading,
      });
      expect(result.current.displayReceiveNfc).toBe(false);

      await rerender({
        requestType: Invoice.Lightning,
        requestState: PaymentRequestState.Created,
      });
      expect(result.current.displayReceiveNfc).toBe(true);
    });

    it('opens NFC receive only once per amount set', async () => {
      const { result, rerender } = await renderPending({
        requestType: Invoice.Lightning,
        requestState: PaymentRequestState.Loading,
      });
      await waitFor(() => expect(mockIsSupported).toHaveBeenCalled());

      await rerender({
        requestType: Invoice.Lightning,
        requestState: PaymentRequestState.Created,
      });
      expect(result.current.displayReceiveNfc).toBe(true);

      await act(() => {
        result.current.setDisplayReceiveNfc(false);
      });
      await rerender({
        requestType: Invoice.Lightning,
        requestState: PaymentRequestState.Loading,
      });
      await rerender({
        requestType: Invoice.Lightning,
        requestState: PaymentRequestState.Created,
      });

      expect(result.current.displayReceiveNfc).toBe(false);
    });

    it('keeps waiting while the request is a paycode', async () => {
      const { result, rerender } = await renderPending({
        requestType: Invoice.PayCode,
        requestState: PaymentRequestState.Loading,
      });
      await waitFor(() => expect(mockIsSupported).toHaveBeenCalled());

      await rerender({
        requestType: Invoice.PayCode,
        requestState: PaymentRequestState.Created,
      });
      expect(result.current.displayReceiveNfc).toBe(false);

      await rerender({
        requestType: Invoice.Lightning,
        requestState: PaymentRequestState.Created,
      });
      expect(result.current.displayReceiveNfc).toBe(true);
    });
  });

  it('does not open NFC receive on request changes when no amount was set', async () => {
    const { result, rerender } = await renderHook(
      (props: { requestState: (typeof PaymentRequestState)[keyof typeof PaymentRequestState] }) =>
        useNfcReceive({ ...defaultParams, ...props }),
      { initialProps: { requestState: PaymentRequestState.Loading } },
    );
    await waitFor(() => expect(mockIsSupported).toHaveBeenCalled());

    await rerender({ requestState: PaymentRequestState.Created });

    expect(result.current.displayReceiveNfc).toBe(false);
  });
});
