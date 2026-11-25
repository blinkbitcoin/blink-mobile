import TypesafeI18n from '@app/i18n/i18n-react';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { light } from '@app/rne-theme/colors';
import theme from '@app/rne-theme/theme';
import {
  entryAmountFontSize,
  SEND_HERO_CAPTION_TEST_ID,
  SEND_HERO_PRIMARY_TEST_ID,
  SEND_HERO_SECONDARY_TEST_ID,
  SendHero,
} from '@app/screens/send-bitcoin-screen/send-hero';
import { ThemeProvider } from '@rn-vui/themed';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type React from 'react';
import { AccessibilityInfo, StyleSheet } from 'react-native';
import type { TestInstance as ReactTestInstance } from 'test-renderer';

const style = (node: ReactTestInstance) => StyleSheet.flatten(node.props.style);

loadLocale('en');

const hero = (props: Partial<React.ComponentProps<typeof SendHero>> = {}) => (
  <TypesafeI18n locale="en">
    <ThemeProvider theme={theme}>
      <SendHero caption="Sending" primaryAmount="$0.57" {...props} />
    </ThemeProvider>
  </TypesafeI18n>
);

const renderHero = (props: Partial<React.ComponentProps<typeof SendHero>> = {}) =>
  render(hero(props));

describe('SendHero', () => {
  it('shows the caption, the amount and the wallet-unit amount', async () => {
    await renderHero({ secondaryAmount: '746 SAT' });

    expect(screen.getByTestId(SEND_HERO_CAPTION_TEST_ID).props.children).toBe('Sending');
    expect(screen.getByTestId(SEND_HERO_PRIMARY_TEST_ID).props.children).toBe('$0.57');
    expect(screen.getByTestId(SEND_HERO_SECONDARY_TEST_ID).props.children).toBe('746 SAT');
  });

  it('drops the second line when there is no second currency', async () => {
    await renderHero();

    expect(screen.queryByTestId(SEND_HERO_SECONDARY_TEST_ID)).toBeNull();
  });

  it('draws the send icon at 32 with no background behind it', async () => {
    await renderHero();

    const icon = screen.getByTestId('icon-send');
    // Host elements only: the icon's host sits straight in the frame.
    const frame = icon.parent;
    expect(style(frame as ReactTestInstance)).toEqual(
      expect.objectContaining({ width: 44, height: 44 }),
    );
    expect(style(frame as ReactTestInstance).backgroundColor).toBeUndefined();
  });

  /** Review reads the amount back at Figma's heading sizes. */
  it('uses the settled type sizes when it is not active', async () => {
    await renderHero({ secondaryAmount: '746 SAT' });

    expect(style(screen.getByTestId(SEND_HERO_CAPTION_TEST_ID))).toEqual(
      expect.objectContaining({ fontSize: 12, lineHeight: 18 }),
    );
    expect(style(screen.getByTestId(SEND_HERO_PRIMARY_TEST_ID))).toEqual(
      expect.objectContaining({ fontSize: 20, lineHeight: 24 }),
    );
    expect(style(screen.getByTestId(SEND_HERO_SECONDARY_TEST_ID))).toEqual(
      expect.objectContaining({ fontSize: 14, lineHeight: 20 }),
    );
  });

  /** Amount entry leads with the amount being typed, so both lines are larger there. */
  it('uses the entry type sizes when it is active', async () => {
    await renderHero({ active: true, secondaryAmount: '746 SAT' });

    expect(style(screen.getByTestId(SEND_HERO_PRIMARY_TEST_ID))).toEqual(
      expect.objectContaining({ fontSize: 36, lineHeight: 38 }),
    );
    expect(style(screen.getByTestId(SEND_HERO_SECONDARY_TEST_ID))).toEqual(
      expect.objectContaining({ fontSize: 18, lineHeight: 24 }),
    );
  });

  it('draws an empty entry amount at 36 on 38', async () => {
    await renderHero({ active: true, isEmpty: true, primaryAmount: '$0.00' });

    expect(style(screen.getByTestId(SEND_HERO_PRIMARY_TEST_ID))).toEqual(
      expect.objectContaining({ fontSize: 36, lineHeight: 38 }),
    );
  });

  it('stops shrinking the entry amount at 22 on 24 from ten digits', async () => {
    await renderHero({ active: true, primaryAmount: '1,000,000,000 SAT' });

    expect(style(screen.getByTestId(SEND_HERO_PRIMARY_TEST_ID))).toEqual(
      expect.objectContaining({ fontSize: 22, lineHeight: 24 }),
    );
  });

  describe('entryAmountFontSize', () => {
    const cases: [amount: string, isEmpty: boolean, expected: number][] = [
      ['$0', false, 36],
      ['$0.00', true, 36],
      ['$5', false, 36],
      ['$12', false, 36],
      ['12,345 SAT', false, 36],
      ['123,456 SAT', false, 33],
      ['12,345,678 SAT', false, 28],
      ['100,000,000 SAT', false, 25],
      ['1,000,000,000 SAT', false, 22],
      ['$1,234,567,890.12', false, 22],
    ];

    cases.forEach(([amount, isEmpty, expected]) => {
      it(`sizes ${amount} (empty: ${isEmpty}) at ${expected}`, () => {
        expect(entryAmountFontSize(amount, isEmpty)).toBe(expected);
      });
    });
  });

  it('mutes both lines while the amount is still empty', async () => {
    await renderHero({ active: true, isEmpty: true, secondaryAmount: '0 SAT' });

    expect(style(screen.getByTestId(SEND_HERO_PRIMARY_TEST_ID)).color).toBe(light.grey2);
    expect(style(screen.getByTestId(SEND_HERO_SECONDARY_TEST_ID)).color).toBe(light.grey3);
  });

  it('swaps the typed currency when the amount is pressed', async () => {
    const onSwapCurrency = jest.fn();
    await renderHero({ active: true, secondaryAmount: '746 SAT', onSwapCurrency });

    await fireEvent.press(screen.getByTestId(SEND_HERO_PRIMARY_TEST_ID));

    expect(onSwapCurrency).toHaveBeenCalledTimes(1);
  });

  it('copies the caption on a long press where one is offered', async () => {
    const onCaptionLongPress = jest.fn();
    await renderHero({ active: true, onCaptionLongPress });

    await fireEvent(screen.getByTestId(SEND_HERO_CAPTION_TEST_ID), 'longPress');

    expect(onCaptionLongPress).toHaveBeenCalledTimes(1);
  });

  describe('screen reader', () => {
    beforeEach(() => {
      jest.useFakeTimers();
      jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
      jest.mocked(AccessibilityInfo.announceForAccessibility).mockClear();
    });

    afterEach(() => {
      jest.useRealTimers();
      jest.restoreAllMocks();
    });

    /** Reads the amount, not the test IDs on its lines. */
    it('reads the caption and both amounts as their text', async () => {
      await renderHero({ caption: 'alice@blink.sv', secondaryAmount: '746 SAT' });

      expect(screen.getByLabelText('alice@blink.sv')).toBeTruthy();
      expect(screen.getByLabelText('$0.57, 746 SAT')).toBeTruthy();
      expect(screen.queryByLabelText(SEND_HERO_PRIMARY_TEST_ID)).toBeNull();
      expect(screen.queryByLabelText(SEND_HERO_CAPTION_TEST_ID)).toBeNull();
    });

    it("offers the caption's copy as an action, since a long press can't be found by ear", async () => {
      const onCaptionLongPress = jest.fn();
      await renderHero({ caption: 'alice@blink.sv', onCaptionLongPress });

      const caption = screen.getByLabelText('alice@blink.sv');
      expect(caption.props.accessibilityActions).toEqual([{ name: 'longpress', label: 'Copy' }]);
      await fireEvent(caption, 'accessibilityAction', {
        nativeEvent: { actionName: 'longpress' },
      });

      expect(onCaptionLongPress).toHaveBeenCalledTimes(1);
    });

    it('says what pressing the amount does where it swaps the currency', async () => {
      await renderHero({ active: true, secondaryAmount: '746 SAT', onSwapCurrency: jest.fn() });

      expect(screen.getByLabelText('$0.57, 746 SAT').props.accessibilityHint).toBe(
        'Switches the currency you type the amount in',
      );
    });

    it('speaks the amount once typing pauses, and only the last one', async () => {
      const { rerender } = await render(hero({ active: true, secondaryAmount: '0 SAT' }));
      await act(() => jest.runAllTimers());
      expect(AccessibilityInfo.announceForAccessibility).not.toHaveBeenCalled();

      await rerender(hero({ active: true, primaryAmount: '$1', secondaryAmount: '1,300 SAT' }));
      await rerender(hero({ active: true, primaryAmount: '$12', secondaryAmount: '15,600 SAT' }));
      await act(() => jest.runAllTimers());

      expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledTimes(1);
      expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith('$12, 15,600 SAT');
    });

    it('stays quiet about a settled amount', async () => {
      const { rerender } = await render(hero({ primaryAmount: '$1' }));
      await rerender(hero({ primaryAmount: '$2' }));
      await act(() => jest.runAllTimers());

      expect(AccessibilityInfo.announceForAccessibility).not.toHaveBeenCalled();
    });
  });
});
