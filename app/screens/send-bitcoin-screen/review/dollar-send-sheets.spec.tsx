import {
  DollarSendSheets,
  useDollarSendSheets,
} from '@app/screens/send-bitcoin-screen/review/dollar-send-sheets';
import { SelfCustodialErrorCode } from '@app/types/sdk-error-code';
import { act, render, renderHook } from '@testing-library/react-native';

type SheetProps = {
  isVisible: boolean;
  testID: string;
  title: string;
  body: string;
  primaryLabel: string;
  onPrimaryPress: () => void;
  secondaryLabel?: string;
  onSecondaryPress?: () => void;
  onClose: () => void;
  onHidden?: () => void;
  hasHaptic?: boolean;
};

const mockSheets: SheetProps[] = [];
jest.mock('@app/components/error-msg-bottom-sheet', () => ({
  ErrorMsgBottomSheet: (props: SheetProps) => {
    mockSheets.push(props);
    return null;
  },
}));

/** Every translation returns its own key path, so a test can tell which string was used. */
jest.mock('@app/i18n/i18n-react', () => {
  const translation = (path: string): object =>
    new Proxy(() => path, {
      get: (_, key) => translation(path ? `${path}.${String(key)}` : String(key)),
    });
  return { useI18nContext: () => ({ LL: translation('') }) };
});

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate }),
}));

const mockGoHome = jest.fn();
jest.mock('@app/screens/send-bitcoin-screen/hooks/use-home-on-back-after-send', () => ({
  useGoHomeAfterSend: () => mockGoHome,
}));

/** The sheet with this test ID as last drawn. */
const sheet = (testID: string): SheetProps => {
  const found = [...mockSheets].reverse().find((props) => props.testID === testID);
  if (!found) throw new Error(`no sheet ${testID}`);
  return found;
};
const priceMoved = () => sheet('review-price-moved-bottom-sheet');
const unpaid = () => sheet('review-unpaid-conversion-bottom-sheet');

const closePriceMoved = jest.fn();
const closeUnpaidConversion = jest.fn();

const renderSheets = (unpaidConversionCode?: string) =>
  render(
    <DollarSendSheets
      isPriceMovedVisible
      closePriceMoved={closePriceMoved}
      unpaidConversionCode={unpaidConversionCode}
      isUnpaidConversionVisible
      closeUnpaidConversion={closeUnpaidConversion}
    />,
  );

describe('useDollarSendSheets', () => {
  it('opens and closes the price sheet', async () => {
    const { result } = await renderHook(() => useDollarSendSheets());
    expect(result.current.isPriceMovedVisible).toBe(false);

    await act(() => result.current.showPriceMoved());
    expect(result.current.isPriceMovedVisible).toBe(true);

    await act(() => result.current.closePriceMoved());
    expect(result.current.isPriceMovedVisible).toBe(false);
  });

  it('keeps the unpaid code once its sheet closes, so the copy holds while it slides out', async () => {
    const { result } = await renderHook(() => useDollarSendSheets());

    await act(() => result.current.showUnpaidConversion(SelfCustodialErrorCode.ConvertedNotSent));
    expect(result.current.isUnpaidConversionVisible).toBe(true);
    expect(result.current.unpaidConversionCode).toBe(SelfCustodialErrorCode.ConvertedNotSent);

    await act(() => result.current.closeUnpaidConversion());
    expect(result.current.isUnpaidConversionVisible).toBe(false);
    expect(result.current.unpaidConversionCode).toBe(SelfCustodialErrorCode.ConvertedNotSent);
  });
});

describe('DollarSendSheets', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSheets.length = 0;
  });

  it('closes the price sheet from its action, without a haptic of its own', async () => {
    await renderSheets();

    expect(priceMoved()).toMatchObject({
      isVisible: true,
      title: 'SendBitcoinConfirmationScreen.priceMovedTitle',
      body: 'SendBitcoinConfirmationScreen.priceMovedBody',
      primaryLabel: 'SendBitcoinConfirmationScreen.priceMovedAction',
      hasHaptic: false,
    });
    priceMoved().onPrimaryPress();
    priceMoved().onClose();
    expect(closePriceMoved).toHaveBeenCalledTimes(2);
  });

  it('offers Transfer for converted dollars, and opens it only once the sheet has gone', async () => {
    await renderSheets(SelfCustodialErrorCode.ConvertedNotSent);

    expect(unpaid()).toMatchObject({
      title: 'SendBitcoinConfirmationScreen.unpaidConversionTitle',
      body: 'SendBitcoinConfirmationScreen.unpaidConversionBody',
      primaryLabel: 'SendBitcoinConfirmationScreen.convertToDollars',
      secondaryLabel: 'common.okay',
    });

    unpaid().onPrimaryPress();
    expect(closeUnpaidConversion).toHaveBeenCalledTimes(1);
    expect(mockNavigate).not.toHaveBeenCalled();

    unpaid().onHidden?.();
    unpaid().onHidden?.();
    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith('conversionDetails');
  });

  it('opens nothing when the sheet goes without Transfer asked for', async () => {
    await renderSheets(SelfCustodialErrorCode.ConvertedNotSent);

    unpaid().onHidden?.();

    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('goes Home from Okay and from closing the sheet', async () => {
    await renderSheets(SelfCustodialErrorCode.ConvertedNotSent);

    unpaid().onSecondaryPress?.();
    unpaid().onClose();

    expect(mockGoHome).toHaveBeenCalledTimes(2);
  });

  it('only acknowledges when stable balance converts the sats back by itself', async () => {
    await renderSheets(SelfCustodialErrorCode.ConvertedNotSentConvertingBack);

    expect(unpaid()).toMatchObject({
      body: 'SendBitcoinConfirmationScreen.unpaidConversionConvertingBackBody',
      primaryLabel: 'common.okay',
    });
    expect(unpaid().secondaryLabel).toBeUndefined();

    unpaid().onPrimaryPress();
    expect(mockGoHome).toHaveBeenCalledTimes(1);
    expect(closeUnpaidConversion).not.toHaveBeenCalled();
  });
});
