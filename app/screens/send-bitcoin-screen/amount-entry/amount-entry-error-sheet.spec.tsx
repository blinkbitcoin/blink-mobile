import TypesafeI18n from '@app/i18n/i18n-react';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import theme from '@app/rne-theme/theme';
import {
  AmountEntryErrorSheet,
  type LnurlInvoiceError,
} from '@app/screens/send-bitcoin-screen/amount-entry/amount-entry-error-sheet';
import { ThemeProvider } from '@rn-vui/themed';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import type React from 'react';

type SheetProps = {
  isVisible: boolean;
  onClose: () => void;
  title: string;
  body: React.ReactNode;
  primaryLabel: string;
  onPrimaryPress: () => void;
  onHidden?: () => void;
};

/** What the sheet was last asked to show; its own behaviour has a spec of its own. Its
 *  body is drawn in the same tree while it shows, so a link in it can be pressed: a second
 *  render would leave this one mounted into the next test. */
let mockSheet: SheetProps;
jest.mock('@app/components/error-msg-bottom-sheet', () => ({
  ErrorMsgBottomSheet: (props: SheetProps) => {
    mockSheet = props;
    const { Text } = jest.requireActual('react-native');
    return props.isVisible ? <Text testID="error-sheet-body">{props.body}</Text> : null;
  },
}));

const mockStartOver = jest.fn();
jest.mock('@app/screens/send-bitcoin-screen/hooks/use-review-exits', () => ({
  useReviewExits: () => ({ startOver: mockStartOver }),
}));

/** The contact options as last asked for; the modal has a spec of its own. */
let mockContact: { isVisible: boolean; toggleModal: () => void };
jest.mock('@app/components/contact-modal/contact-modal', () => ({
  __esModule: true,
  SupportChannels: { Faq: 'faq', StatusPage: 'statusPage', Email: 'email' },
  default: (props: { isVisible: boolean; toggleModal: () => void }) => {
    mockContact = props;
    return null;
  },
}));

jest.mock('@app/hooks', () => ({
  useAppConfig: () => ({ appConfig: { blinkInstance: { name: 'Blink' } } }),
}));

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate }),
}));

loadLocale('en');
const LL = i18nObject('en');

type Props = React.ComponentProps<typeof AmountEntryErrorSheet>;

const noErrors: Props = {
  lnurlError: undefined,
  limitMessage: undefined,
  limitLink: undefined,
  selfPaymentMessage: undefined,
  feeError: undefined,
  canSetAmount: true,
  reopenRequest: 0,
  onRetryLimits: undefined,
  onRetry: undefined,
  onChangeAmount: jest.fn(),
};

const wrap = (children: React.ReactNode) => (
  <ThemeProvider theme={theme}>
    <TypesafeI18n locale="en">{children}</TypesafeI18n>
  </ThemeProvider>
);

const renderSheet = async (props: Partial<Props> = {}) => {
  const ui = (next: Partial<Props>) => wrap(<AmountEntryErrorSheet {...noErrors} {...next} />);
  const { rerender } = await render(ui(props));
  return { rerender: (next: Partial<Props>) => rerender(ui(next)) };
};

const press = () => act(() => mockSheet.onPrimaryPress());

/** The body as the sheet draws it, for one that carries a link. */
const renderBody = async () => within(screen.getByTestId('error-sheet-body'));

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
    const limitMessage = 'Over by $100.00. To increase your limit, <link>Upgrade</link>';

    it('opens on its own with Change amount', async () => {
      await renderSheet({ limitMessage });

      expect(mockSheet).toMatchObject({
        isVisible: true,
        title: LL.SendBitcoinScreen.problemSheetTitle(),
        primaryLabel: LL.SendBitcoinConfirmationScreen.changeAmount(),
      });
      expect((await renderBody()).getByText('Upgrade')).toBeTruthy();
    });

    /** blink-wip#2357, Figma 17226:68092: Level Zero and One raise the limit by upgrading. */
    it('closes and opens Account settings on Upgrade', async () => {
      const onChangeAmount = jest.fn();
      await renderSheet({ limitMessage, limitLink: 'upgrade', onChangeAmount });

      await fireEvent.press((await renderBody()).getByRole('link', { name: 'Upgrade' }));
      await act(() => mockSheet.onHidden?.());

      expect(mockNavigate).toHaveBeenCalledWith('accountScreen');
      expect(mockContact.isVisible).toBe(false);
      expect(mockSheet.isVisible).toBe(false);
      expect(onChangeAmount).not.toHaveBeenCalled();
    });

    /** blink-wip#2357: Level Two and Three have no upgrade left, so support raises it. */
    it('closes and opens the contact options on Contact support', async () => {
      const onChangeAmount = jest.fn();
      await renderSheet({
        limitMessage: 'Over by $100.00. To increase your limit, <link>Contact support</link>',
        limitLink: 'support',
        onChangeAmount,
      });
      expect(mockContact.isVisible).toBe(false);

      await fireEvent.press((await renderBody()).getByRole('link', { name: 'Contact support' }));

      // Not alongside the close: only once the sheet's window has gone.
      expect(mockContact.isVisible).toBe(false);
      expect(mockSheet.isVisible).toBe(false);
      await act(() => mockSheet.onHidden?.());

      expect(mockContact.isVisible).toBe(true);
      expect(mockNavigate).not.toHaveBeenCalled();
      expect(onChangeAmount).not.toHaveBeenCalled();

      await act(() => mockContact.toggleModal());
      expect(mockContact.isVisible).toBe(false);
    });

    it('offers Cancel, which starts the send over, when the payment carries its amount', async () => {
      const onChangeAmount = jest.fn();
      await renderSheet({ limitMessage, onChangeAmount, canSetAmount: false });

      expect(mockSheet.primaryLabel).toBe(LL.common.cancel());
      await press();

      expect(mockStartOver).toHaveBeenCalledTimes(1);
      expect(onChangeAmount).not.toHaveBeenCalled();
      expect(mockSheet.isVisible).toBe(false);
    });

    it('closes and empties the amount on Change amount', async () => {
      const onChangeAmount = jest.fn();
      await renderSheet({ limitMessage, limitLink: 'support', onChangeAmount });

      await press();
      await act(() => mockSheet.onHidden?.());
      expect(mockContact.isVisible).toBe(false);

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

    /** L3: asking the same service again could only bring another wrong invoice. */
    it('starts the send over on Change destination when retrying is unsafe', async () => {
      const onRetry = jest.fn();
      await renderSheet({ lnurlError: { ...unreachable, canRetry: false }, onRetry });

      expect(mockSheet.primaryLabel).toBe(LL.SendBitcoinScreen.changeDestination());
      await press();

      expect(onRetry).not.toHaveBeenCalled();
      expect(mockStartOver).toHaveBeenCalledTimes(1);
      expect(mockSheet.isVisible).toBe(false);
    });

    it('offers Change destination when the screen has no retry to give', async () => {
      await renderSheet({ lnurlError: unreachable });

      expect(mockSheet.primaryLabel).toBe(LL.SendBitcoinScreen.changeDestination());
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

  describe('a self-custodial fee quote that failed (blink-wip#2357)', () => {
    const networkError = {
      message: LL.SendBitcoinScreen.sdkNetworkError(),
      canRetry: true,
      attempt: 1,
    };
    const genericError = {
      message: LL.SendBitcoinScreen.sdkGenericError(),
      canRetry: false,
      attempt: 1,
    };

    it('repeats Next on Try again after a network error', async () => {
      const onRetry = jest.fn();
      await renderSheet({ feeError: networkError, onRetry });

      expect(mockSheet).toMatchObject({
        isVisible: true,
        body: networkError.message,
        primaryLabel: LL.SendBitcoinConfirmationScreen.tryAgain(),
      });
      await press();

      expect(onRetry).toHaveBeenCalledTimes(1);
      expect(mockSheet.isVisible).toBe(false);
    });

    it('empties the amount on Change amount after any other failure', async () => {
      const onChangeAmount = jest.fn();
      await renderSheet({ feeError: genericError, onRetry: jest.fn(), onChangeAmount });

      expect(mockSheet.primaryLabel).toBe(LL.SendBitcoinConfirmationScreen.changeAmount());
      await press();

      expect(onChangeAmount).toHaveBeenCalledTimes(1);
    });

    it('offers Cancel instead when the payment carries its amount', async () => {
      await renderSheet({ feeError: genericError, canSetAmount: false });

      expect(mockSheet.primaryLabel).toBe(LL.common.cancel());
      await press();

      expect(mockStartOver).toHaveBeenCalledTimes(1);
    });

    it('stays closed while the same failure stands, though it is passed in anew', async () => {
      const { rerender } = await renderSheet({ feeError: networkError });
      await act(() => mockSheet.onClose());

      await rerender({ feeError: { ...networkError } });

      expect(mockSheet.isVisible).toBe(false);
    });

    /** A fast failure can land in the same render as the retry: only its count tells it
     *  from the one that was closed. */
    it('opens again when a retry fails the same way, with nothing between them', async () => {
      const { rerender } = await renderSheet({ feeError: networkError, onRetry: jest.fn() });
      await press();

      await rerender({ feeError: { ...networkError, attempt: networkError.attempt + 1 } });

      expect(mockSheet.isVisible).toBe(true);
    });
  });

  describe('a tap on the line under the amount', () => {
    it('shows a closed sheet again', async () => {
      const limitMessage = 'Over the limit';
      const { rerender } = await renderSheet({ limitMessage });
      await act(() => mockSheet.onClose());
      expect(mockSheet.isVisible).toBe(false);

      await rerender({ limitMessage, reopenRequest: 1 });

      expect(mockSheet.isVisible).toBe(true);
    });

    it('shows nothing once the error is gone', async () => {
      const { rerender } = await renderSheet({ limitMessage: 'Over the limit' });
      await act(() => mockSheet.onClose());

      await rerender({ reopenRequest: 1 });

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
      feeError: { message: 'Fee failed', canRetry: true, attempt: 1 },
    };

    it('leads with the failed invoice request', async () => {
      await renderSheet(everything);

      expect(mockSheet.body).toBe(unreachable.message);
    });

    it('then the unread limit, then the limit, then the address, then the fee', async () => {
      const { rerender } = await renderSheet({ ...everything, lnurlError: undefined });
      expect(mockSheet.body).toBe(LL.SendBitcoinScreen.limitsUnavailable());

      await rerender({ ...everything, lnurlError: undefined, onRetryLimits: undefined });
      expect((await renderBody()).getByText('Over the limit')).toBeTruthy();

      await rerender({ selfPaymentMessage: 'Your own address', feeError: everything.feeError });
      expect(mockSheet.body).toBe('Your own address');

      await rerender({ feeError: everything.feeError });
      expect(mockSheet.body).toBe('Fee failed');
    });
  });
});
