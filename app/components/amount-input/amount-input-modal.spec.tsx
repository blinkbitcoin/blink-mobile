import { AmountInputModal } from '@app/components/amount-input/amount-input-modal';
import { WalletCurrency } from '@app/graphql/generated';
import { fireEvent, render } from '@testing-library/react-native';
import type * as React from 'react';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 34, left: 0, right: 0 }),
}));

jest.mock('@rn-vui/themed', () => ({
  // Runs the component's own style factory against a minimal theme.
  makeStyles:
    (factory: (theme: { colors: Record<string, string> }, props: unknown) => unknown) =>
    (props: unknown) =>
      factory(
        {
          colors: {
            backgroundDefault: 'backgroundDefault',
            textDisabled: 'textDisabled',
            neutral: 'neutral',
            scrim: 'scrim',
          },
        },
        props,
      ),
}));

// The preset's Modal mock renders nothing while hidden, so there would be no host
// element left to read the visibility from. This one keeps the host `Modal` (and
// its props) in the tree and only drops the content while hidden.
jest.mock('react-native/Libraries/Modal/Modal', () => {
  const ReactActual = jest.requireActual('react');
  const Modal = ({ children, ...props }: { children?: React.ReactNode; visible?: boolean }) =>
    ReactActual.createElement('Modal', props, props.visible === false ? null : children);
  return { __esModule: true, default: Modal };
});

let capturedAmountInputScreenProps: Record<string, unknown> = {};

jest.mock('@app/components/amount-input-screen', () => ({
  AmountInputScreen: (props: Record<string, unknown>) => {
    capturedAmountInputScreenProps = props;
    const RN = jest.requireActual('react-native');
    return <RN.View testID="amount-input-screen" />;
  },
}));

type Node = ReturnType<Awaited<ReturnType<typeof render>>['getByTestId']>;

/** The sheet and the backdrop are bare Pressables, found by walking up from the screen
 *  to the host views that take the touch responder. */
const pressablesAround = (screen: Node) => {
  const pressables: Node[] = [];
  for (let node: Node | null = screen; node; node = node.parent) {
    if (typeof node.props.onResponderRelease === 'function') pressables.push(node);
  }
  const [sheet, overlay] = pressables;
  return { sheet, overlay };
};

/** The one host native modal in the tree. */
const getModal = (container: Node) => {
  const modals = container.queryAll((node) => node.type === 'Modal');
  expect(modals).toHaveLength(1);
  return modals[0];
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

  it('renders AmountInputScreen inside the modal when open', async () => {
    const { getByTestId } = await render(<AmountInputModal {...defaultProps} />);

    expect(getByTestId('amount-input-screen')).toBeTruthy();
  });

  it('calls close on Android back dismiss (onRequestClose)', async () => {
    const { container } = await render(<AmountInputModal {...defaultProps} />);

    await fireEvent(getModal(container), 'requestClose');

    expect(mockClose).toHaveBeenCalledTimes(1);
  });

  it('passes moneyAmount as initialAmount', async () => {
    const moneyAmount = {
      amount: 500,
      currency: WalletCurrency.Btc,
      currencyCode: 'SAT',
    };

    await render(<AmountInputModal {...defaultProps} moneyAmount={moneyAmount} />);

    expect(capturedAmountInputScreenProps.initialAmount).toBe(moneyAmount);
  });

  it('passes maxAmount and minAmount through', async () => {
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

    await render(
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

  it('calls onSetAmount and close when AmountInputScreen submits an amount', async () => {
    await render(<AmountInputModal {...defaultProps} onSetAmount={mockOnSetAmount} />);

    const setAmountFn = capturedAmountInputScreenProps.setAmount as (
      amount: Record<string, unknown>,
    ) => void;
    expect(setAmountFn).toBeDefined();

    const amount = { amount: 100, currency: 'BTC', currencyCode: 'SAT' };
    setAmountFn(amount);

    expect(mockClose).toHaveBeenCalledTimes(1);
    expect(mockOnSetAmount).toHaveBeenCalledWith(amount);
  });

  it('does not pass setAmount when onSetAmount is undefined', async () => {
    await render(<AmountInputModal {...defaultProps} />);

    expect(capturedAmountInputScreenProps.setAmount).toBeUndefined();
  });
  it('closes when the backdrop is tapped', async () => {
    const { getByTestId } = await render(<AmountInputModal {...defaultProps} />);
    const overlay = pressablesAround(getByTestId('amount-input-screen')).overlay;

    await fireEvent.press(overlay);

    expect(mockClose).toHaveBeenCalledTimes(1);
  });

  it('keeps a tap on the sheet from reaching the backdrop', async () => {
    const { getByTestId } = await render(<AmountInputModal {...defaultProps} />);
    const sheet = pressablesAround(getByTestId('amount-input-screen')).sheet;
    const stopPropagation = jest.fn();

    await fireEvent.press(sheet, { stopPropagation });

    expect(stopPropagation).toHaveBeenCalledTimes(1);
    expect(mockClose).not.toHaveBeenCalled();
  });

  it('only closes on dismiss when no amount was submitted', async () => {
    const { getByTestId } = await render(
      <AmountInputModal {...defaultProps} onSetAmount={mockOnSetAmount} />,
    );

    await fireEvent.press(pressablesAround(getByTestId('amount-input-screen')).overlay);

    expect(mockClose).toHaveBeenCalledTimes(1);
    expect(mockOnSetAmount).not.toHaveBeenCalled();
  });

  it('hands a submitted amount over only once', async () => {
    const { getByTestId } = await render(
      <AmountInputModal {...defaultProps} onSetAmount={mockOnSetAmount} />,
    );
    const setAmountFn = capturedAmountInputScreenProps.setAmount as (
      amount: Record<string, unknown>,
    ) => void;

    setAmountFn({ amount: 100, currency: 'BTC', currencyCode: 'SAT' });
    await fireEvent.press(pressablesAround(getByTestId('amount-input-screen')).overlay);

    expect(mockClose).toHaveBeenCalledTimes(2);
    expect(mockOnSetAmount).toHaveBeenCalledTimes(1);
  });

  it('passes the visibility through to the native modal', async () => {
    const { container } = await render(<AmountInputModal {...defaultProps} isOpen={false} />);

    const modal = getModal(container);
    expect(modal.props.visible).toBe(false);
    expect(modal.props.transparent).toBe(true);
    expect(modal.props.animationType).toBe('slide');
  });

  it('passes the wallet currency and converter to the input screen', async () => {
    await render(<AmountInputModal {...defaultProps} />);

    expect(capturedAmountInputScreenProps.walletCurrency).toBe(WalletCurrency.Btc);
    expect(capturedAmountInputScreenProps.convertMoneyAmount).toBe(mockConvertMoneyAmount);
  });
  it('pads the sheet by the bottom safe-area inset', async () => {
    const { getByTestId } = await render(<AmountInputModal {...defaultProps} />);
    const { sheet, overlay } = pressablesAround(getByTestId('amount-input-screen'));

    expect(sheet.props.style).toMatchObject({
      paddingBottom: 34,
      backgroundColor: 'backgroundDefault',
      borderColor: 'neutral',
    });
    expect(overlay.props.style).toMatchObject({ backgroundColor: 'scrim' });
  });
});
