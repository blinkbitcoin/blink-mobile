import TypesafeI18n from '@app/i18n/i18n-react';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { HighFeeSheet } from '@app/screens/send-bitcoin-screen/high-fee-sheet';
import { render } from '@testing-library/react-native';

type SheetProps = {
  isVisible: boolean;
  onClose: () => void;
  title: string;
  body: string;
  primaryLabel: string;
  onPrimaryPress: () => void;
  secondaryLabel?: string;
  onSecondaryPress?: () => void;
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

const renderSheet = (props: Partial<React.ComponentProps<typeof HighFeeSheet>> = {}) => {
  const all = { isVisible: true, onAccept: jest.fn(), onClose: jest.fn(), ...props };
  return render(
    <TypesafeI18n locale="en">
      <HighFeeSheet {...all} />
    </TypesafeI18n>,
  ).then(() => all);
};

describe('HighFeeSheet', () => {
  beforeEach(() => jest.clearAllMocks());

  it('warns that the fee is high, with cancelling as the main action', async () => {
    await renderSheet();

    expect(mockSheet).toMatchObject({
      isVisible: true,
      title: LL.SendBitcoinScreen.highFeeSheet.title(),
      body: LL.SendBitcoinScreen.highFeeSheet.body(),
      primaryLabel: LL.SendBitcoinScreen.highFeeSheet.cancelPayment(),
      secondaryLabel: LL.SendBitcoinScreen.highFeeSheet.acceptFee(),
    });
  });

  it('starts the send over on cancel, and only accepts on the secondary action', async () => {
    const { onAccept } = await renderSheet();

    mockSheet.onPrimaryPress();
    expect(mockStartOver).toHaveBeenCalledTimes(1);
    expect(onAccept).not.toHaveBeenCalled();

    mockSheet.onSecondaryPress?.();
    expect(onAccept).toHaveBeenCalledTimes(1);
  });

  it('hands its visibility and close to the sheet', async () => {
    const { onClose } = await renderSheet({ isVisible: false });

    expect(mockSheet.isVisible).toBe(false);
    mockSheet.onClose();
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
