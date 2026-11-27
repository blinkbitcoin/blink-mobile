import { usePaymentActions } from '@app/screens/receive-bitcoin-screen/hooks/use-payment-actions';
import { Invoice } from '@app/screens/receive-bitcoin-screen/payment/index.types';
import { haptics } from '@app/utils/haptics';
import { act, renderHook } from '@testing-library/react-native';
import { Alert, Share } from 'react-native';

jest.mock('@app/utils/haptics', () => ({ haptics: { select: jest.fn() } }));

const mockLL = {
  ReceiveScreen: {
    copyClipboard: jest.fn(() => 'Copied lightning invoice'),
    copyClipboardBitcoin: jest.fn(() => 'Copied bitcoin address'),
    copyClipboardPaycode: jest.fn(() => 'Copied paycode'),
  },
};

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({ LL: mockLL }),
}));

const mockToastShow = jest.fn();
jest.mock('@app/utils/toast', () => ({
  toastShow: (...args: readonly Record<string, unknown>[]) => mockToastShow(...args),
}));

const mockSetString = jest.fn();
jest.mock('@react-native-clipboard/clipboard', () => ({
  setString: (...args: readonly string[]) => mockSetString(...args),
}));

const mockRecordError = jest.fn();
jest.mock('@react-native-firebase/crashlytics', () =>
  jest.requireActual('@mocks/firebase-modular').fromNamespaced('getCrashlytics', () => ({
    recordError: (...args: readonly Error[]) => mockRecordError(...args),
    log: jest.fn(),
  })),
);

// toastShow receives the message as a function of LL; resolve it the way toastShow would
const toastMessage = (): string => {
  const { message } = mockToastShow.mock.calls[0][0] as {
    message: (ll: typeof mockLL) => string;
  };
  return message(mockLL);
};

describe('usePaymentActions', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('copyToClipboard', () => {
    it('does nothing when copyableContent is undefined', async () => {
      const { result } = await renderHook(() =>
        usePaymentActions({ copyableContent: undefined, invoiceType: Invoice.Lightning }),
      );

      await act(() => {
        result.current.copyToClipboard();
      });

      expect(mockSetString).not.toHaveBeenCalled();
      expect(mockToastShow).not.toHaveBeenCalled();
      expect(haptics.select).not.toHaveBeenCalled();
    });

    it('fires the select haptic once per copy, with the toast', async () => {
      const order: string[] = [];
      jest.mocked(haptics.select).mockImplementationOnce(() => order.push('haptic'));
      mockToastShow.mockImplementationOnce(() => order.push('toast'));
      const { result } = await renderHook(() =>
        usePaymentActions({
          copyableContent: 'lnbc1invoice',
          invoiceType: Invoice.Lightning,
        }),
      );

      await act(() => {
        result.current.copyToClipboard();
      });

      expect(haptics.select).toHaveBeenCalledTimes(1);
      expect(order).toEqual(['haptic', 'toast']);
    });

    it('copies content and shows lightning toast', async () => {
      const { result } = await renderHook(() =>
        usePaymentActions({
          copyableContent: 'lnbc1invoice',
          invoiceType: Invoice.Lightning,
        }),
      );

      await act(() => {
        result.current.copyToClipboard();
      });

      expect(mockSetString).toHaveBeenCalledWith('lnbc1invoice');
      expect(mockToastShow).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'success',
          LL: mockLL,
        }),
      );
      expect(toastMessage()).toBe('Copied lightning invoice');
    });

    it('copies content and shows onchain toast', async () => {
      const { result } = await renderHook(() =>
        usePaymentActions({
          copyableContent: 'bc1qtest',
          invoiceType: Invoice.OnChain,
        }),
      );

      await act(() => {
        result.current.copyToClipboard();
      });

      expect(mockSetString).toHaveBeenCalledWith('bc1qtest');
      expect(mockToastShow).toHaveBeenCalledTimes(1);
      expect(toastMessage()).toBe('Copied bitcoin address');
    });

    it('copies content and shows paycode toast', async () => {
      const { result } = await renderHook(() =>
        usePaymentActions({
          copyableContent: 'user@blink.sv',
          invoiceType: Invoice.PayCode,
        }),
      );

      await act(() => {
        result.current.copyToClipboard();
      });

      expect(mockSetString).toHaveBeenCalledWith('user@blink.sv');
      expect(mockToastShow).toHaveBeenCalledTimes(1);
      expect(toastMessage()).toBe('Copied paycode');
    });
  });

  describe('share', () => {
    it('does nothing when copyableContent is undefined', async () => {
      const shareSpy = jest.spyOn(Share, 'share');
      const { result } = await renderHook(() =>
        usePaymentActions({ copyableContent: undefined, invoiceType: Invoice.Lightning }),
      );

      await act(async () => {
        await result.current.share();
      });

      expect(shareSpy).not.toHaveBeenCalled();
    });

    it('shares content via Share API', async () => {
      const shareSpy = jest.spyOn(Share, 'share').mockResolvedValue({
        action: Share.sharedAction,
        activityType: undefined,
      });

      const { result } = await renderHook(() =>
        usePaymentActions({
          copyableContent: 'lnbc1invoice',
          invoiceType: Invoice.Lightning,
        }),
      );

      await act(async () => {
        await result.current.share();
      });

      expect(shareSpy).toHaveBeenCalledWith({ message: 'lnbc1invoice' });
    });

    it('records error on share failure', async () => {
      const error = new Error('Share failed');
      jest.spyOn(Share, 'share').mockRejectedValue(error);
      const alertSpy = jest.spyOn(Alert, 'alert');

      const { result } = await renderHook(() =>
        usePaymentActions({
          copyableContent: 'lnbc1invoice',
          invoiceType: Invoice.Lightning,
        }),
      );

      await act(async () => {
        await result.current.share();
      });

      expect(mockRecordError).toHaveBeenCalledWith(error);
      expect(alertSpy).toHaveBeenCalledWith('Share failed');
    });

    it('ignores non-Error rejection', async () => {
      jest.spyOn(Share, 'share').mockRejectedValue('string error');

      const { result } = await renderHook(() =>
        usePaymentActions({
          copyableContent: 'lnbc1invoice',
          invoiceType: Invoice.Lightning,
        }),
      );

      await act(async () => {
        await result.current.share();
      });

      expect(mockRecordError).not.toHaveBeenCalled();
    });
  });
});
