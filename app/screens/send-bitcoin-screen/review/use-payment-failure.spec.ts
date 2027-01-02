import type { WalletCurrency } from '@app/graphql/generated';
import type { PaymentDetail } from '@app/screens/send-bitcoin-screen/payment-details/index.types';
import { usePaymentFailure } from '@app/screens/send-bitcoin-screen/review/use-payment-failure';
import { act, renderHook } from '@testing-library/react-native';

const mockActionFor = jest.fn((_raw?: string) => 'home');
jest.mock('@app/screens/send-bitcoin-screen/error-msg-action', () => ({
  useErrorMsgAction: () => mockActionFor,
}));

const paymentDetail = {} as PaymentDetail<WalletCurrency>;

describe('usePaymentFailure', () => {
  beforeEach(() => jest.clearAllMocks());

  it('shows nothing until a send fails', async () => {
    const { result } = await renderHook(() => usePaymentFailure(paymentDetail));

    expect(result.current.paymentFailure).toBeUndefined();
    expect(result.current.failedSend).toBeUndefined();
    expect(result.current.errorMsgActionFor).toBe(mockActionFor);
  });

  it("takes a failure's action from its raw reason", async () => {
    mockActionFor.mockReturnValueOnce('tryAgain');
    const { result } = await renderHook(() => usePaymentFailure(paymentDetail));

    await act(() => result.current.setPaymentError('It failed', 'raw reason'));

    expect(mockActionFor).toHaveBeenCalledWith('raw reason');
    expect(result.current.paymentFailure).toEqual({ message: 'It failed', action: 'tryAgain' });
  });

  it('keeps an action given outright, for failures the raw text says nothing about', async () => {
    const { result } = await renderHook(() => usePaymentFailure(paymentDetail));

    await act(() => result.current.setPaymentError('Already paid', undefined, 'home'));

    expect(mockActionFor).not.toHaveBeenCalled();
    expect(result.current.paymentFailure).toEqual({ message: 'Already paid', action: 'home' });
  });

  it('clears the failure and what the send said, then sends, on send anyway', async () => {
    const { result } = await renderHook(() => usePaymentFailure(paymentDetail));
    await act(() => {
      result.current.setPaymentError('It failed');
      result.current.setFailedSend({ preimage: 'abc' });
    });
    expect(result.current.failedSend).toEqual({ preimage: 'abc' });

    const send = jest.fn();
    await act(() => result.current.sendAnyway(send));

    expect(send).toHaveBeenCalledTimes(1);
    expect(result.current.paymentFailure).toBeUndefined();
    expect(result.current.failedSend).toBeUndefined();
  });
});
