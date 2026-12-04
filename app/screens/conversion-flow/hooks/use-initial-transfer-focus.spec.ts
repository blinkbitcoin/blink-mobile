import { ConvertInputType } from '@app/components/transfer-amount-input';
import { WalletCurrency } from '@app/graphql/generated';
import { useInitialTransferFocus } from '@app/screens/conversion-flow/hooks/use-initial-transfer-focus';
import type { InputValues } from '@app/screens/conversion-flow/use-convert-money-details';
import type { TransferInputCurrency } from '@app/store/persistent-state/last-transfer-choice';
import { act, renderHook } from '@testing-library/react-native';

const field = (id: ConvertInputType, formattedAmount: string) => ({
  id,
  amount: { amount: 0, currency: WalletCurrency.Btc, currencyCode: 'BTC' },
  isFocused: false,
  formattedAmount,
});

const inputValues = {
  fromInput: field(ConvertInputType.FROM, 'raw from'),
  toInput: field(ConvertInputType.TO, 'raw to'),
  currencyInput: field(ConvertInputType.CURRENCY, 'raw currency'),
  formattedAmount: '',
} as unknown as InputValues;

const formattedValues = {
  ...inputValues,
  fromInput: field(ConvertInputType.FROM, '1 SAT'),
  toInput: field(ConvertInputType.TO, '$0.01'),
} as unknown as InputValues;

type Props = {
  overlaysReady: boolean;
  fromCurrency: WalletCurrency | undefined;
  lastInputCurrency?: TransferInputCurrency;
  isCurrencyVisible?: boolean;
  inputFormattedValues?: InputValues | null;
};

const focusPhysically = jest.fn();
const setFocusedInputValues = jest.fn();

const renderFocus = (initialProps: Props) =>
  renderHook(
    ({
      overlaysReady,
      fromCurrency,
      lastInputCurrency,
      isCurrencyVisible = false,
      inputFormattedValues = null,
    }: Props) =>
      useInitialTransferFocus({
        overlaysReady,
        isCurrencyVisible,
        fromCurrency,
        lastInputCurrency,
        inputFormattedValues,
        inputValues,
        focusPhysically,
        setFocusedInputValues,
      }),
    { initialProps },
  );

describe('useInitialTransferFocus', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('waits for the overlays and the direction before focusing anything', async () => {
    const { rerender } = await renderFocus({
      overlaysReady: false,
      fromCurrency: WalletCurrency.Btc,
    });
    await rerender({ overlaysReady: true, fromCurrency: undefined });

    expect(setFocusedInputValues).not.toHaveBeenCalled();
  });

  it('focuses the From field by default, from its raw values before any are formatted', async () => {
    await renderFocus({ overlaysReady: true, fromCurrency: WalletCurrency.Btc });

    expect(setFocusedInputValues).toHaveBeenCalledWith(
      expect.objectContaining({
        id: ConvertInputType.FROM,
        isFocused: true,
        formattedAmount: 'raw from',
      }),
    );

    await act(() => {
      jest.advanceTimersByTime(10);
    });
    expect(focusPhysically).toHaveBeenCalledWith(ConvertInputType.FROM);
  });

  it('focuses the field in the last-typed currency, from its formatted values', async () => {
    await renderFocus({
      overlaysReady: true,
      fromCurrency: WalletCurrency.Btc,
      lastInputCurrency: WalletCurrency.Usd,
      inputFormattedValues: formattedValues,
    });

    expect(setFocusedInputValues).toHaveBeenCalledWith(
      expect.objectContaining({ id: ConvertInputType.TO, formattedAmount: '$0.01' }),
    );
    await act(() => {
      jest.advanceTimersByTime(10);
    });
    expect(focusPhysically).toHaveBeenCalledWith(ConvertInputType.TO);
  });

  it('raises no keyboard for the display currency field', async () => {
    await renderFocus({
      overlaysReady: true,
      fromCurrency: WalletCurrency.Btc,
      isCurrencyVisible: true,
    });

    expect(setFocusedInputValues).toHaveBeenCalledWith(
      expect.objectContaining({ id: ConvertInputType.CURRENCY }),
    );
    await act(() => {
      jest.advanceTimersByTime(10);
    });
    expect(focusPhysically).not.toHaveBeenCalled();
  });

  it('focuses only once, whatever changes after', async () => {
    const { rerender } = await renderFocus({
      overlaysReady: true,
      fromCurrency: WalletCurrency.Btc,
    });
    await rerender({
      overlaysReady: true,
      fromCurrency: WalletCurrency.Usd,
      inputFormattedValues: formattedValues,
    });

    expect(setFocusedInputValues).toHaveBeenCalledTimes(1);
  });
});
