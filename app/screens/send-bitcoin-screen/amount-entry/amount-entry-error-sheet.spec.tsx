import TypesafeI18n from '@app/i18n/i18n-react';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import {
  AmountEntryErrorSheet,
  type LnurlInvoiceError,
} from '@app/screens/send-bitcoin-screen/amount-entry/amount-entry-error-sheet';
import { act, render } from '@testing-library/react-native';
import type React from 'react';

type SheetProps = {
  isVisible: boolean;
  onClose: () => void;
  title: string;
  body: string;
  primaryLabel: string;
  onPrimaryPress: () => void;
};

/** What the sheet was last asked to show; its own behaviour has a spec of its own. */
let mockSheet: SheetProps;
jest.mock('@app/components/error-msg-bottom-sheet', () => ({
  ErrorMsgBottomSheet: (props: SheetProps) => {
    mockSheet = props;
    return null;
  },
}));

const mockStartOver = jest.fn();
jest.mock('@app/screens/send-bitcoin-screen/hooks/use-review-exits', () => ({
  useReviewExits: () => ({ startOver: mockStartOver }),
}));

loadLocale('en');
const LL = i18nObject('en');

type Props = React.ComponentProps<typeof AmountEntryErrorSheet>;

const noErrors: Props = {
  lnurlError: undefined,
  limitMessage: undefined,
  selfPaymentMessage: undefined,
  onRetryLimits: undefined,
  onRetry: undefined,
  onChangeAmount: jest.fn(),
};

const renderSheet = async (props: Partial<Props> = {}) => {
  const ui = (next: Partial<Props>) => (
    <TypesafeI18n locale="en">
      <AmountEntryErrorSheet {...noErrors} {...next} />
    </TypesafeI18n>
  );
  const { rerender } = await render(ui(props));
  return { rerender: (next: Partial<Props>) => rerender(ui(next)) };
};

const press = () => act(() => mockSheet.onPrimaryPress());

const unreachable: LnurlInvoiceError = {
  title: "Couldn't reach the recipient",
  message: 'Their wallet did not answer.',
  canRetry: true,
};

describe('AmountEntryErrorSheet', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('stays hidden while nothing has failed', async () => {
    await renderSheet();

    expect(mockSheet.isVisible).toBe(false);
  });

  describe('over the daily limit (A3)', () => {
    const limitMessage = 'You can send up to $100.00 today.';

    it('opens on its own with Change amount', async () => {
      await renderSheet({ limitMessage });

      expect(mockSheet).toMatchObject({
        isVisible: true,
        title: LL.SendBitcoinScreen.problemSheetTitle(),
        body: limitMessage,
        primaryLabel: LL.SendBitcoinConfirmationScreen.changeAmount(),
      });
    });

    it('closes and empties the amount on Change amount', async () => {
      const onChangeAmount = jest.fn();
      await renderSheet({ limitMessage, onChangeAmount });

      await press();

      expect(onChangeAmount).toHaveBeenCalledTimes(1);
      expect(mockSheet.isVisible).toBe(false);
    });

    it('stays closed while the amount stays over, and opens again on the next crossing', async () => {
      const { rerender } = await renderSheet({ limitMessage });
      await act(() => mockSheet.onClose());

      await rerender({ limitMessage });
      expect(mockSheet.isVisible).toBe(false);

      await rerender({ limitMessage: undefined });
      await rerender({ limitMessage });
      expect(mockSheet.isVisible).toBe(true);
    });
  });

  describe('an invoice request that failed on Next (L1–L3)', () => {
    it("shows the request's own title and message", async () => {
      await renderSheet({ lnurlError: unreachable, onRetry: jest.fn() });

      expect(mockSheet).toMatchObject({
        isVisible: true,
        title: unreachable.title,
        body: unreachable.message,
      });
    });

    it('repeats Next on Try again when retrying is safe', async () => {
      const onRetry = jest.fn();
      await renderSheet({ lnurlError: unreachable, onRetry });

      expect(mockSheet.primaryLabel).toBe(LL.SendBitcoinConfirmationScreen.tryAgain());
      await press();

      expect(onRetry).toHaveBeenCalledTimes(1);
      expect(mockSheet.isVisible).toBe(false);
    });

    it('offers only Close when retrying is unsafe', async () => {
      const onRetry = jest.fn();
      await renderSheet({ lnurlError: { ...unreachable, canRetry: false }, onRetry });

      expect(mockSheet.primaryLabel).toBe(LL.common.close());
      await press();

      expect(onRetry).not.toHaveBeenCalled();
      expect(mockSheet.isVisible).toBe(false);
    });

    it('offers only Close when the screen has no retry to give', async () => {
      await renderSheet({ lnurlError: unreachable });

      expect(mockSheet.primaryLabel).toBe(LL.common.close());
    });
  });

  describe('a daily limit that could not be read', () => {
    it('says so and reads it again on Try again', async () => {
      // The new read is still out: RNTL 14's awaited act settles a read that answers at
      // once, and the sheet would already be back for the next one.
      const onRetryLimits = jest.fn(() => new Promise<void>(() => {}));
      await renderSheet({ onRetryLimits });

      expect(mockSheet).toMatchObject({
        isVisible: true,
        body: LL.SendBitcoinScreen.limitsUnavailable(),
        primaryLabel: LL.SendBitcoinConfirmationScreen.tryAgain(),
      });
      await press();

      expect(onRetryLimits).toHaveBeenCalledTimes(1);
      expect(mockSheet.isVisible).toBe(false);
    });

    it('opens again when the new read fails too', async () => {
      let answer: () => void = () => {};
      const onRetryLimits = jest.fn(
        () =>
          new Promise<void>((resolve) => {
            answer = resolve;
          }),
      );
      await renderSheet({ onRetryLimits });

      await press();
      expect(mockSheet.isVisible).toBe(false);

      await act(async () => answer());
      expect(mockSheet).toMatchObject({
        isVisible: true,
        body: LL.SendBitcoinScreen.limitsUnavailable(),
      });
    });

    it('opens again when the new read rejects', async () => {
      const onRetryLimits = jest.fn(() => Promise.reject(new Error('still unavailable')));
      await renderSheet({ onRetryLimits });

      await act(async () => press());

      expect(mockSheet.isVisible).toBe(true);
    });
  });

  describe('an on-chain address of the sending wallet (#4261)', () => {
    const selfPaymentMessage = 'This address belongs to this wallet.';

    it('starts the send over on Change destination', async () => {
      await renderSheet({ selfPaymentMessage });

      expect(mockSheet.primaryLabel).toBe(LL.SendBitcoinScreen.changeDestination());
      await press();

      expect(mockStartOver).toHaveBeenCalledTimes(1);
      expect(mockSheet.isVisible).toBe(false);
    });

    it('stays closed when only the amount changes', async () => {
      const { rerender } = await renderSheet({ selfPaymentMessage });
      await act(() => mockSheet.onClose());

      await rerender({ selfPaymentMessage, onChangeAmount: jest.fn() });

      expect(mockSheet.isVisible).toBe(false);
    });
  });

  describe('several errors at once', () => {
    const everything: Partial<Props> = {
      lnurlError: unreachable,
      onRetry: jest.fn(),
      onRetryLimits: jest.fn(),
      limitMessage: 'Over the limit',
      selfPaymentMessage: 'Your own address',
    };

    it('leads with the failed invoice request', async () => {
      await renderSheet(everything);

      expect(mockSheet.body).toBe(unreachable.message);
    });

    it('then the unread limit, then the limit, then the address', async () => {
      const { rerender } = await renderSheet({ ...everything, lnurlError: undefined });
      expect(mockSheet.body).toBe(LL.SendBitcoinScreen.limitsUnavailable());

      await rerender({ ...everything, lnurlError: undefined, onRetryLimits: undefined });
      expect(mockSheet.body).toBe('Over the limit');

      await rerender({ selfPaymentMessage: 'Your own address' });
      expect(mockSheet.body).toBe('Your own address');
    });
  });
});
