import {
  AmountInputScreenUI,
  type AmountInputScreenUIProps,
} from '@app/components/amount-input-screen/amount-input-screen-ui';
import { Key } from '@app/components/amount-input-screen/number-pad-reducer';
import TypesafeI18n from '@app/i18n/i18n-react';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import theme from '@app/rne-theme/theme';
import { ThemeProvider } from '@rn-vui/themed';
import { act, fireEvent, render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

loadLocale('en');
const LL = i18nObject('en');
const { lightColors } = theme;
if (!lightColors) throw new Error('theme defines no light colors');
const colors = lightColors;

const onKeyPress = jest.fn();
const onPaste = jest.fn();
const onClearAmount = jest.fn();

const renderUI = async (props: Partial<AmountInputScreenUIProps> = {}) =>
  render(
    <ThemeProvider theme={theme}>
      <TypesafeI18n locale="en">
        <AmountInputScreenUI
          primaryCurrencyCode="USD"
          onKeyPress={onKeyPress}
          onPaste={onPaste}
          onClearAmount={onClearAmount}
          {...props}
        />
      </TypesafeI18n>
    </ThemeProvider>,
  );

const withSecondary = {
  secondaryCurrencyFormattedAmount: '1,500',
  secondaryCurrencyCode: 'BTC',
  secondaryCurrencySymbol: '',
};

/** Starts a touch the way the responder system does, so Pressable reports pressed. */
const holdDown = async (element: Parameters<typeof fireEvent>[0]) =>
  act(async () => {
    await fireEvent(element, 'responderGrant', {
      persist: () => undefined,
      currentTarget: { measure: () => undefined },
      nativeEvent: { touches: [], changedTouches: [], pageX: 0, pageY: 0, timestamp: 0 },
    });
  });

type View = Awaited<ReturnType<typeof renderUI>>;

/** The "0" of the amount, not the keyboard's 0 key (the amount is set smaller). */
const amountZero = (view: View) =>
  view.getAllByText('0').find((node) => StyleSheet.flatten(node.props.style).fontSize === 20);

/** The bordered, grey5-filled group around the amount rows. */
const inputGroupStyle = (view: View) => {
  const groups = view.container.queryAll((node) => {
    const style = StyleSheet.flatten(node.props.style);
    return (
      style?.borderWidth === 1 &&
      style.borderRadius === 12 &&
      style.backgroundColor === colors.surfaceInteractive
    );
  });
  expect(groups).toHaveLength(1);
  return StyleSheet.flatten(groups[0].props.style);
};

/** The hidden paste-catching TextInput (host instance; the only one rendered). */
const pasteInput = (view: View) => {
  const inputs = view.container.queryAll((node) => node.type === 'TextInput');
  expect(inputs).toHaveLength(1);
  return inputs[0];
};

describe('AmountInputScreenUI', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('primary amount', () => {
    it('shows the symbol before the formatted amount', async () => {
      const { getByText } = await renderUI({
        primaryCurrencySymbol: '$',
        primaryCurrencyFormattedAmount: '42.50',
      });

      expect(getByText('$42.50')).toBeTruthy();
    });

    it('shows a bare 0 without symbol or amount', async () => {
      expect(amountZero(await renderUI())).toBeTruthy();
    });

    it('labels the currency pill with the primary currency code', async () => {
      const { getByText } = await renderUI({ primaryCurrencyCode: 'EUR' });

      expect(getByText('EUR')).toBeTruthy();
    });
  });

  describe('secondary amount', () => {
    it('is not shown, and neither is the toggle, without a secondary amount', async () => {
      const { queryByLabelText, queryByText } = await renderUI({
        secondaryCurrencyCode: 'BTC',
        onToggleCurrency: jest.fn(),
      });

      expect(queryByLabelText('Switch currencies')).toBeNull();
      expect(queryByText('BTC')).toBeNull();
    });

    it('shows the secondary amount and currency below the primary one', async () => {
      const { getByText } = await renderUI({
        ...withSecondary,
        secondaryCurrencySymbol: '~',
      });

      expect(getByText('~1,500')).toBeTruthy();
      expect(getByText('BTC')).toBeTruthy();
    });

    it('toggles the currencies when the switch is pressed', async () => {
      const onToggleCurrency = jest.fn();
      const { getByLabelText } = await renderUI({ ...withSecondary, onToggleCurrency });

      const toggle = getByLabelText('Switch currencies');
      expect(toggle.props.accessibilityRole).toBe('button');
      await fireEvent.press(toggle);

      expect(onToggleCurrency).toHaveBeenCalledTimes(1);
    });

    it('dims the switch while it is held down', async () => {
      const { getByLabelText } = await renderUI({
        ...withSecondary,
        onToggleCurrency: jest.fn(),
      });

      expect(
        StyleSheet.flatten(getByLabelText('Switch currencies').props.style).opacity,
      ).toBeUndefined();
      await holdDown(getByLabelText('Switch currencies'));

      expect(StyleSheet.flatten(getByLabelText('Switch currencies').props.style).opacity).toBe(0.7);
    });
  });

  describe('error message', () => {
    it('keeps the error row in place but invisible without an error', async () => {
      const { getByText } = await renderUI();

      const placeholder = getByText(' ');
      expect(StyleSheet.flatten(placeholder.props.style).color).toBe('transparent');
    });

    it('shows the error in the error colour', async () => {
      const { getByText } = await renderUI({ errorMessage: 'Maximum exceeded' });

      const error = getByText('Maximum exceeded');
      expect(StyleSheet.flatten(error.props.style).color).toBe(colors.error);
    });

    it('outlines the input group in the error colour', async () => {
      const view = await renderUI({ errorMessage: 'Maximum exceeded' });

      expect(inputGroupStyle(view).borderColor).toBe(colors.error);
    });

    it('leaves the input group outline transparent without an error', async () => {
      expect(inputGroupStyle(await renderUI()).borderColor).toBe('transparent');
    });
  });

  describe('keyboard', () => {
    it('passes key presses through', async () => {
      const { getByTestId } = await renderUI();

      await fireEvent.press(getByTestId(`Key ${Key[7]}`));
      await fireEvent.press(getByTestId(`Key ${Key.Decimal}`));

      expect(onKeyPress.mock.calls).toEqual([[Key[7]], [Key.Decimal]]);
    });

    it('disables the keys it is told to', async () => {
      const { getByTestId } = await renderUI({ disabledKeys: new Set([Key.Backspace]) });

      await fireEvent.press(getByTestId(`Key ${Key.Backspace}`));

      expect(onKeyPress).not.toHaveBeenCalled();
      expect(getByTestId(`Key ${Key.Backspace}`).props.accessibilityState.disabled).toBe(true);
    });
  });

  describe('pasting', () => {
    it('strips everything but digits and separators, and drops thousands commas', async () => {
      const view = await renderUI();

      await fireEvent.changeText(pasteInput(view), '$1,234.50 USD');

      expect(onPaste).toHaveBeenCalledWith(1234.5);
    });

    it('ignores a paste with more than one decimal point', async () => {
      const view = await renderUI();

      await fireEvent.changeText(pasteInput(view), '1.2.3');

      expect(onPaste).not.toHaveBeenCalled();
    });

    // Pinned as-is: text with no digits at all pastes as 0.
    it('pastes 0 for text without any digits', async () => {
      const view = await renderUI();

      await fireEvent.changeText(pasteInput(view), 'hello');

      expect(onPaste).toHaveBeenCalledWith(0);
    });

    it('never shows the soft keyboard or the pasted text', async () => {
      const view = await renderUI();

      const input = pasteInput(view);
      expect(input.props.value).toBe('');
      expect(input.props.showSoftInputOnFocus).toBe(false);
      expect(input.props.caretHidden).toBe(true);
    });
  });

  describe('set amount button', () => {
    it('submits when pressed', async () => {
      const onSetAmountPress = jest.fn();
      const { getByText } = await renderUI({ onSetAmountPress });

      await fireEvent.press(getByText(LL.AmountInputScreen.setAmount()));

      expect(onSetAmountPress).toHaveBeenCalledTimes(1);
    });

    it('is disabled when setting the amount is disabled', async () => {
      const onSetAmountPress = jest.fn();
      const { getByText } = await renderUI({ onSetAmountPress, setAmountDisabled: true });

      await fireEvent.press(getByText(LL.AmountInputScreen.setAmount()));

      expect(onSetAmountPress).not.toHaveBeenCalled();
    });

    it('is disabled without a submit handler', async () => {
      const { getByTestId } = await renderUI();

      expect(getByTestId(LL.AmountInputScreen.setAmount()).props.accessibilityState.disabled).toBe(
        true,
      );
    });
  });
});
