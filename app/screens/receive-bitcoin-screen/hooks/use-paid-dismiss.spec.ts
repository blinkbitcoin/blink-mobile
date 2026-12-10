import { usePaidDismiss } from '@app/screens/receive-bitcoin-screen/hooks/use-paid-dismiss';
import {
  PaymentRequestState,
  type PaymentRequestStateType,
} from '@app/screens/receive-bitcoin-screen/payment/index.types';
import { renderHook } from '@testing-library/react-native';

const mockPopTo = jest.fn();
const mockDispatch = jest.fn();
const mockGetState = jest.fn();

jest.mock('@react-navigation/native', () => ({
  StackActions: jest.requireActual('@react-navigation/native').StackActions,
  useNavigation: () => ({
    popTo: mockPopTo,
    dispatch: mockDispatch,
    getState: mockGetState,
  }),
  useRoute: () => ({ key: 'receive-key' }),
}));

const stack = (...routes: [string, string][]) => ({
  key: 'root-key',
  routes: routes.map(([name, key]) => ({ name, key })),
});

const popOf = (count: number) => ({
  type: 'POP',
  payload: { count },
  source: 'receive-key',
  target: 'root-key',
});

const renderDismiss = (initial: PaymentRequestStateType) =>
  renderHook(({ state }: { state: PaymentRequestStateType }) => usePaidDismiss(state), {
    initialProps: { state: initial },
  });

describe('usePaidDismiss', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    mockGetState.mockReturnValue(stack(['Primary', 'home-key'], ['receiveBitcoin', 'receive-key']));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('shows the success badge on a plain receive and goes back after 5 s', async () => {
    const { result, rerender } = await renderDismiss(PaymentRequestState.Created);

    await rerender({ state: PaymentRequestState.Paid });

    expect(result.current).toEqual({ completed: true, converting: false });
    jest.advanceTimersByTime(4999);
    expect(mockDispatch).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(mockDispatch).toHaveBeenCalledTimes(1);
    expect(mockDispatch).toHaveBeenCalledWith(popOf(1));
    expect(mockPopTo).not.toHaveBeenCalled();
  });

  it('shows Converting while a Dollar receive converts', async () => {
    const { result, rerender } = await renderDismiss(PaymentRequestState.Created);

    await rerender({ state: PaymentRequestState.Converting });

    expect(result.current).toEqual({ completed: false, converting: true });
    expect(mockPopTo).not.toHaveBeenCalled();
  });

  it('skips the success badge and goes straight to Home once the conversion settles', async () => {
    const { result, rerender } = await renderDismiss(PaymentRequestState.Created);

    await rerender({ state: PaymentRequestState.Converting });
    await rerender({ state: PaymentRequestState.Paid });

    expect(result.current).toEqual({ completed: false, converting: true });
    expect(mockDispatch).toHaveBeenCalledTimes(1);
    expect(mockDispatch).toHaveBeenCalledWith(popOf(1));
    jest.advanceTimersByTime(5000);
    expect(mockDispatch).toHaveBeenCalledTimes(1);
    expect(mockPopTo).not.toHaveBeenCalled();
  });

  it('pops every screen between Home and this receive once the conversion settles', async () => {
    mockGetState.mockReturnValue(
      stack(
        ['Primary', 'home-key'],
        ['scanningQRCode', 'scan-key'],
        ['receiveBitcoin', 'receive-key'],
        ['transactionDetail', 'detail-key'],
      ),
    );
    const { rerender } = await renderDismiss(PaymentRequestState.Created);

    await rerender({ state: PaymentRequestState.Converting });
    await rerender({ state: PaymentRequestState.Paid });

    expect(mockDispatch).toHaveBeenCalledWith(popOf(2));
  });

  it('falls back to popping to Home when no Home sits under this receive', async () => {
    mockGetState.mockReturnValue(stack(['receiveBitcoin', 'receive-key']));
    const { rerender } = await renderDismiss(PaymentRequestState.Created);

    await rerender({ state: PaymentRequestState.Converting });
    await rerender({ state: PaymentRequestState.Paid });

    expect(mockPopTo).toHaveBeenCalledWith('Primary');
    expect(mockDispatch).not.toHaveBeenCalled();
  });

  describe("a wait that isn't a conversion, as a card deposit's credit", () => {
    const renderCredit = async () =>
      renderHook(
        ({ state }: { state: PaymentRequestStateType }) =>
          usePaidDismiss(state, { isConversion: false }),
        { initialProps: { state: PaymentRequestState.Created } },
      );

    it('shows the wait, then the success badge, and goes back where it was opened', async () => {
      const { result, rerender } = await renderCredit();

      await rerender({ state: PaymentRequestState.Converting });
      expect(result.current).toEqual({ completed: false, converting: true });
      await rerender({ state: PaymentRequestState.Paid });

      expect(result.current).toEqual({ completed: true, converting: false });
      expect(mockDispatch).not.toHaveBeenCalled();
      jest.advanceTimersByTime(5000);
      expect(mockDispatch).toHaveBeenCalledWith(popOf(1));
      expect(mockPopTo).not.toHaveBeenCalled();
    });
  });

  it('cancels the pending dismissal when the screen unmounts', async () => {
    const { unmount } = await renderDismiss(PaymentRequestState.Paid);

    await unmount();
    jest.advanceTimersByTime(5000);

    expect(mockDispatch).not.toHaveBeenCalled();
  });

  it('does nothing before the request is paid', async () => {
    await renderDismiss(PaymentRequestState.Created);

    jest.advanceTimersByTime(5000);

    expect(mockDispatch).not.toHaveBeenCalled();
    expect(mockPopTo).not.toHaveBeenCalled();
  });
});
