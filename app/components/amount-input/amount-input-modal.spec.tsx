import { AmountInputModal } from '@app/components/amount-input/amount-input-modal';
import { WalletCurrency } from '@app/graphql/generated';
import { fireEvent, render } from '@testing-library/react-native';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 34, left: 0, right: 0 }),
}));

jest.mock('@rn-vui/themed', () => ({
  // Runs the component's own style factory against a minimal theme.
  makeStyles:
    (factory: (theme: { colors: Record<string, string> }, props: unknown) => unknown) =>
    (props: unknown) =>
      factory({ colors: { white: 'white', grey3: 'grey3', grey4: 'grey4' } }, props),
}));

let capturedAmountInputScreenProps: Record<string, unknown> = {};

jest.mock('@app/components/amount-input-screen', () => ({
  AmountInputScreen: (props: Record<string, unknown>) => {
    capturedAmountInputScreenProps = props;
    const RN = jest.requireActual('react-native');
    return <RN.View testID="amount-input-screen" />;
  },
}));

type Node = ReturnType<ReturnType<typeof render>['getByTestId']>;

/** The sheet and the backdrop are bare Pressables, found by walking up from the screen. */
const pressablesAround = (screen: Node) => {
  const pressables: Node[] = [];
  for (let node: Node | null = screen; node; node = node.parent) {
    if (typeof node.type !== 'string' && node.props.onPress) pressables.push(node);
  }
  const [sheet, overlay] = pressables;
  return { sheet, overlay };
};

describe('AmountInputModal', () => {
  const mockClose = jest.fn();
  const mockOnSetAmount = jest.fn();
  const mockConvertMoneyAmount = jest.fn();

  const defaultProps = {
    walletCurrency: WalletCurrency.Btc,
    convertMoneyAmount: mockConvertMoneyAmount,
    isOpen: true,
    close: mockClose,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    capturedAmountInputScreenProps = {};
  });

  it('renders AmountInputScreen inside the modal when open', () => {
    const { getByTestId } = render(<AmountInputModal {...defaultProps} />);

    expect(getByTestId('amount-input-screen')).toBeTruthy();
  });

  it('calls close on Android back dismiss (onRequestClose)', () => {
    // eslint-disable-next-line camelcase -- testing-library exposes this API verbatim
    const { UNSAFE_getByType } = render(<AmountInputModal {...defaultProps} />);
    const Modal = jest.requireActual('react-native').Modal;

    // eslint-disable-next-line camelcase
    fireEvent(UNSAFE_getByType(Modal), 'requestClose');

    expect(mockClose).toHaveBeenCalledTimes(1);
  });

  it('passes moneyAmount as initialAmount', () => {
    const moneyAmount = {
      amount: 500,
      currency: WalletCurrency.Btc,
      currencyCode: 'SAT',
    };

    render(<AmountInputModal {...defaultProps} moneyAmount={moneyAmount} />);

    expect(capturedAmountInputScreenProps.initialAmount).toBe(moneyAmount);
  });

  it('passes maxAmount and minAmount through', () => {
    const maxAmount = {
      amount: 10000,
      currency: 'DisplayCurrency' as const,
      currencyCode: 'USD',
    };
    const minAmount = {
      amount: 100,
      currency: 'DisplayCurrency' as const,
      currencyCode: 'USD',
    };

    render(
      <AmountInputModal
        {...defaultProps}
        maxAmount={maxAmount}
        maxAmountIsBalance
        minAmount={minAmount}
      />,
    );

    expect(capturedAmountInputScreenProps.maxAmount).toBe(maxAmount);
    expect(capturedAmountInputScreenProps.maxAmountIsBalance).toBe(true);
    expect(capturedAmountInputScreenProps.minAmount).toBe(minAmount);
  });

  it('calls onSetAmount and close when AmountInputScreen submits an amount', () => {
    render(<AmountInputModal {...defaultProps} onSetAmount={mockOnSetAmount} />);

    const setAmountFn = capturedAmountInputScreenProps.setAmount as (
      amount: Record<string, unknown>,
    ) => void;
    expect(setAmountFn).toBeDefined();

    const amount = { amount: 100, currency: 'BTC', currencyCode: 'SAT' };
    setAmountFn(amount);

    expect(mockClose).toHaveBeenCalledTimes(1);
    expect(mockOnSetAmount).toHaveBeenCalledWith(amount);
  });

  it('does not pass setAmount when onSetAmount is undefined', () => {
    render(<AmountInputModal {...defaultProps} />);

    expect(capturedAmountInputScreenProps.setAmount).toBeUndefined();
  });
  it('closes when the backdrop is tapped', () => {
    const { getByTestId } = render(<AmountInputModal {...defaultProps} />);
    const overlay = pressablesAround(getByTestId('amount-input-screen')).overlay;

    fireEvent.press(overlay);

    expect(mockClose).toHaveBeenCalledTimes(1);
  });

  it('keeps a tap on the sheet from reaching the backdrop', () => {
    const { getByTestId } = render(<AmountInputModal {...defaultProps} />);
    const sheet = pressablesAround(getByTestId('amount-input-screen')).sheet;
    const stopPropagation = jest.fn();

    fireEvent.press(sheet, { stopPropagation });

    expect(stopPropagation).toHaveBeenCalledTimes(1);
    expect(mockClose).not.toHaveBeenCalled();
  });

  it('only closes on dismiss when no amount was submitted', () => {
    const { getByTestId } = render(
      <AmountInputModal {...defaultProps} onSetAmount={mockOnSetAmount} />,
    );

    fireEvent.press(pressablesAround(getByTestId('amount-input-screen')).overlay);

    expect(mockClose).toHaveBeenCalledTimes(1);
    expect(mockOnSetAmount).not.toHaveBeenCalled();
  });

  it('hands a submitted amount over only once', () => {
    const { getByTestId } = render(
      <AmountInputModal {...defaultProps} onSetAmount={mockOnSetAmount} />,
    );
    const setAmountFn = capturedAmountInputScreenProps.setAmount as (
      amount: Record<string, unknown>,
    ) => void;

    setAmountFn({ amount: 100, currency: 'BTC', currencyCode: 'SAT' });
    fireEvent.press(pressablesAround(getByTestId('amount-input-screen')).overlay);

    expect(mockClose).toHaveBeenCalledTimes(2);
    expect(mockOnSetAmount).toHaveBeenCalledTimes(1);
  });

  it('passes the visibility through to the native modal', () => {
    // eslint-disable-next-line camelcase
    const { UNSAFE_getByType } = render(<AmountInputModal {...defaultProps} isOpen={false} />);
    const Modal = jest.requireActual('react-native').Modal;

    // eslint-disable-next-line camelcase
    const modal = UNSAFE_getByType(Modal);
    expect(modal.props.visible).toBe(false);
    expect(modal.props.transparent).toBe(true);
    expect(modal.props.animationType).toBe('slide');
  });

  it('passes the wallet currency and converter to the input screen', () => {
    render(<AmountInputModal {...defaultProps} />);

    expect(capturedAmountInputScreenProps.walletCurrency).toBe(WalletCurrency.Btc);
    expect(capturedAmountInputScreenProps.convertMoneyAmount).toBe(mockConvertMoneyAmount);
  });
  it('pads the sheet by the bottom safe-area inset', () => {
    const { getByTestId } = render(<AmountInputModal {...defaultProps} />);
    const { sheet, overlay } = pressablesAround(getByTestId('amount-input-screen'));

    expect(sheet.props.style).toMatchObject({
      paddingBottom: 34,
      backgroundColor: 'white',
      borderColor: 'grey4',
    });
    expect(overlay.props.style).toMatchObject({ backgroundColor: 'rgba(0,0,0,0.5)' });
  });
});
