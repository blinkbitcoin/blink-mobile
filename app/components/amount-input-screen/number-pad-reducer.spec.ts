import {
  formatNumberPadNumber,
  getDisabledKeys,
  isKeyAccepted,
  Key,
  type NumberPadNumber,
  type NumberPadReducerAction,
  NumberPadReducerActionType,
  type NumberPadReducerState,
  numberPadReducer,
  numberPadToString,
  parseStringToNumberPad,
} from '@app/components/amount-input-screen/number-pad-reducer';

import { WalletCurrency } from '@app/graphql/generated';
import type { CurrencyInfo } from '@app/hooks/use-display-currency';
import type { WalletOrDisplayCurrency } from '@app/types/amounts';
import { describe, it } from '@jest/globals';
import { groupedInLocale, withDeviceLocale } from '../../../__tests__/helpers/device-locale';

const currencyInfo: Record<WalletOrDisplayCurrency, CurrencyInfo> = {
  BTC: {
    symbol: '',
    minorUnitToMajorUnitOffset: 0,
    showFractionDigits: false,
    currencyCode: 'SAT',
  },
  USD: {
    symbol: '$',
    minorUnitToMajorUnitOffset: 2,
    showFractionDigits: true,
    currencyCode: 'USD',
  },
  DisplayCurrency: {
    symbol: '$',
    minorUnitToMajorUnitOffset: 2,
    showFractionDigits: true,
    currencyCode: 'USD',
  },
};

const emptyNumber: NumberPadNumber = {
  majorAmount: '',
  minorAmount: '',
  hasDecimal: false,
};

describe('parseStringToNumberPad', () => {
  it('parses integer string', () => {
    const result = parseStringToNumberPad('1000');
    expect(result).toEqual({
      majorAmount: '1000',
      minorAmount: '',
      hasDecimal: false,
    });
  });

  it('parses decimal string', () => {
    const result = parseStringToNumberPad('1000.50');
    expect(result).toEqual({
      majorAmount: '1000',
      minorAmount: '50',
      hasDecimal: true,
    });
  });

  it('parses string with trailing decimal', () => {
    const result = parseStringToNumberPad('1000.');
    expect(result).toEqual({
      majorAmount: '1000',
      minorAmount: '',
      hasDecimal: true,
    });
  });

  it('parses empty string', () => {
    const result = parseStringToNumberPad('');
    expect(result).toEqual({
      majorAmount: '',
      minorAmount: '',
      hasDecimal: false,
    });
  });

  it('parses zero', () => {
    const result = parseStringToNumberPad('0');
    expect(result).toEqual({
      majorAmount: '0',
      minorAmount: '',
      hasDecimal: false,
    });
  });

  it('returns an empty number for anything that is not a plain decimal', () => {
    expect(parseStringToNumberPad('12a')).toEqual(emptyNumber);
    expect(parseStringToNumberPad('1.2.3')).toEqual(emptyNumber);
    expect(parseStringToNumberPad('-5')).toEqual(emptyNumber);
  });

  it('trims surrounding whitespace before parsing', () => {
    expect(parseStringToNumberPad('  7.5 ')).toEqual({
      majorAmount: '7',
      minorAmount: '5',
      hasDecimal: true,
    });
  });

  it('parses decimal less than 1', () => {
    const result = parseStringToNumberPad('0.99');
    expect(result).toEqual({
      majorAmount: '0',
      minorAmount: '99',
      hasDecimal: true,
    });
  });
});

describe('numberPadToString', () => {
  it('converts integer numberPad to string', () => {
    const numberPad: NumberPadNumber = {
      majorAmount: '1000',
      minorAmount: '',
      hasDecimal: false,
    };
    expect(numberPadToString(numberPad)).toBe('1000');
  });

  it('converts decimal numberPad to string', () => {
    const numberPad: NumberPadNumber = {
      majorAmount: '1000',
      minorAmount: '50',
      hasDecimal: true,
    };
    expect(numberPadToString(numberPad)).toBe('1000.50');
  });

  it('converts numberPad with trailing decimal to string', () => {
    const numberPad: NumberPadNumber = {
      majorAmount: '1000',
      minorAmount: '',
      hasDecimal: true,
    };
    expect(numberPadToString(numberPad)).toBe('1000.');
  });

  it('converts empty numberPad to zero', () => {
    const numberPad: NumberPadNumber = {
      majorAmount: '',
      minorAmount: '',
      hasDecimal: false,
    };
    expect(numberPadToString(numberPad)).toBe('0');
  });

  it('converts decimal with empty major to string with zero', () => {
    const numberPad: NumberPadNumber = {
      majorAmount: '',
      minorAmount: '50',
      hasDecimal: true,
    };
    expect(numberPadToString(numberPad)).toBe('0.50');
  });
});

describe('formatNumberPadNumber', () => {
  /**
   * The literals below are how en-US groups digits. formatNumberPadNumber
   * deliberately follows the device locale, so the locale has to be stated for
   * them to mean anything; otherwise they assert whatever locale the machine
   * running the suite is set to. The block after this one covers the others.
   */
  withDeviceLocale('en-US');

  it('returns empty string for empty amounts with non-BTC currency', () => {
    expect(
      formatNumberPadNumber({
        numberPadNumber: emptyNumber,
        currency: 'DisplayCurrency',
        currencyInfo,
      }),
    ).toBe('');
  });

  it("returns '0 SAT' for empty amounts with BTC (noSuffix=false)", () => {
    expect(
      formatNumberPadNumber({
        numberPadNumber: emptyNumber,
        currency: WalletCurrency.Btc,
        currencyInfo,
      }),
    ).toBe('0 SAT');
  });

  it('returns empty string for empty amounts with BTC (noSuffix=true)', () => {
    expect(
      formatNumberPadNumber({
        numberPadNumber: emptyNumber,
        currency: WalletCurrency.Btc,
        currencyInfo,
        noSuffix: true,
      }),
    ).toBe('');
  });

  it('formats BTC integer with suffix', () => {
    expect(
      formatNumberPadNumber({
        numberPadNumber: { majorAmount: '1500', minorAmount: '', hasDecimal: false },
        currency: WalletCurrency.Btc,
        currencyInfo,
      }),
    ).toBe('1,500 SAT');
  });

  it('formats BTC integer without suffix when noSuffix=true', () => {
    expect(
      formatNumberPadNumber({
        numberPadNumber: { majorAmount: '1500', minorAmount: '', hasDecimal: false },
        currency: WalletCurrency.Btc,
        currencyInfo,
        noSuffix: true,
      }),
    ).toBe('1,500');
  });

  it('formats USD integer without decimal', () => {
    expect(
      formatNumberPadNumber({
        numberPadNumber: { majorAmount: '42', minorAmount: '', hasDecimal: false },
        currency: WalletCurrency.Usd,
        currencyInfo,
      }),
    ).toBe('42');
  });

  it('formats USD with decimal places', () => {
    expect(
      formatNumberPadNumber({
        numberPadNumber: { majorAmount: '42', minorAmount: '99', hasDecimal: true },
        currency: WalletCurrency.Usd,
        currencyInfo,
      }),
    ).toBe('42.99');
  });

  it('formats USD with trailing decimal', () => {
    expect(
      formatNumberPadNumber({
        numberPadNumber: { majorAmount: '42', minorAmount: '', hasDecimal: true },
        currency: WalletCurrency.Usd,
        currencyInfo,
      }),
    ).toBe('42.');
  });

  it('formats zero major with decimal', () => {
    expect(
      formatNumberPadNumber({
        numberPadNumber: { majorAmount: '0', minorAmount: '5', hasDecimal: true },
        currency: WalletCurrency.Usd,
        currencyInfo,
      }),
    ).toBe('0.5');
  });

  it('formats BTC with decimal and suffix', () => {
    expect(
      formatNumberPadNumber({
        numberPadNumber: { majorAmount: '10', minorAmount: '5', hasDecimal: true },
        currency: WalletCurrency.Btc,
        currencyInfo,
      }),
    ).toBe('10.5 SAT');
  });

  it('formats large number with commas', () => {
    expect(
      formatNumberPadNumber({
        numberPadNumber: { majorAmount: '1000000', minorAmount: '', hasDecimal: false },
        currency: WalletCurrency.Usd,
        currencyInfo,
      }),
    ).toBe('1,000,000');
  });

  it('formats DisplayCurrency amounts', () => {
    expect(
      formatNumberPadNumber({
        numberPadNumber: { majorAmount: '25', minorAmount: '50', hasDecimal: true },
        currency: 'DisplayCurrency',
        currencyInfo,
      }),
    ).toBe('25.50');
  });
});

/**
 * The amount being typed is grouped the way the user's own device groups
 * digits — that is what the bare `toLocaleString()` in formatNumberPadNumber is
 * for. These run the same code as if the device were set to each locale in
 * turn; converted amounts elsewhere in the app stay pinned to "en-US" (see
 * formatCurrencyHelper in @app/hooks/use-display-currency).
 */
describe('formatNumberPadNumber follows the device locale', () => {
  const formatBtc = (majorAmount: string, minorAmount = '') =>
    formatNumberPadNumber({
      numberPadNumber: { majorAmount, minorAmount, hasDecimal: Boolean(minorAmount) },
      currency: WalletCurrency.Btc,
      currencyInfo,
    });

  /**
   * Locales that group with a plain "," or "." are stable enough across CLDR
   * releases to spell out, which keeps a real oracle in the suite rather than
   * one derived from the same ICU data as the code. hi-IN groups in lakhs, so
   * it also catches swapping the separator while keeping en-US's pattern.
   */
  const STABLE_GROUPING = [
    { deviceLocale: 'en-US', hundredThousand: '100,000', million: '1,000,000' },
    { deviceLocale: 'de-DE', hundredThousand: '100.000', million: '1.000.000' },
    { deviceLocale: 'hi-IN', hundredThousand: '1,00,000', million: '10,00,000' },
  ];

  describe.each(STABLE_GROUPING)(
    'on a device set to $deviceLocale',
    ({ deviceLocale, hundredThousand, million }) => {
      withDeviceLocale(deviceLocale);

      it('groups the major amount the way the device does', () => {
        expect(formatBtc('100000')).toBe(`${hundredThousand} SAT`);
        expect(formatBtc('1000000')).toBe(`${million} SAT`);
      });

      it("leaves the decimal separator as the '.' the keypad types", () => {
        /**
         * Only grouping is localised: the minor amount is appended verbatim
         * after a literal ".", because "." is the key the number pad offers.
         * In de-DE that reads as "100.000.5", the group and decimal separators
         * being the same character.
         */
        expect(formatBtc('100000', '5')).toBe(`${hundredThousand}.5 SAT`);
      });
    },
  );

  /**
   * Which space these group with is CLDR-version dependent (fr-FR moved from
   * U+00A0 to U+202F in CLDR 34, and en-ZA is still on U+00A0), so the
   * separator is read from the same ICU data rather than hardcoded. The
   * assertion is that the number pad followed the device, not which byte that
   * locale uses this year; the en-US check below is what makes that bite.
   */
  describe.each(['fr-FR', 'en-ZA'])('on a device set to %s', (deviceLocale) => {
    withDeviceLocale(deviceLocale);

    it('groups the major amount the way the device does', () => {
      expect(formatBtc('100000')).toBe(`${groupedInLocale(100000, deviceLocale)} SAT`);
    });

    it('does not fall back to en-US grouping', () => {
      expect(formatBtc('100000')).not.toBe('100,000 SAT');
    });
  });
});

const stateOf = (
  numberPadNumber: Partial<NumberPadNumber>,
  numberOfDecimalsAllowed = 2,
): NumberPadReducerState => ({
  numberPadNumber: { ...emptyNumber, ...numberPadNumber },
  numberOfDecimalsAllowed,
  currency: 'DisplayCurrency',
});

const press = (state: NumberPadReducerState, key: Key) =>
  numberPadReducer(state, {
    action: NumberPadReducerActionType.HandleKeyPress,
    payload: { key },
  });

const paste = (state: NumberPadReducerState, keys: number) =>
  numberPadReducer(state, {
    action: NumberPadReducerActionType.HandlePaste,
    payload: { keys },
  });

describe('getDisabledKeys', () => {
  it('disables backspace on an empty number', () => {
    expect([...getDisabledKeys(stateOf({}))]).toEqual([Key.Backspace]);
  });

  it('disables the decimal key when the currency has no decimals', () => {
    expect([...getDisabledKeys(stateOf({ majorAmount: '5' }, 0))]).toEqual([Key.Decimal]);
  });

  it('disables the decimal key once a decimal has been typed', () => {
    expect([...getDisabledKeys(stateOf({ hasDecimal: true }))]).toEqual([Key.Decimal]);
  });

  it('disables both on an empty number in a currency without decimals', () => {
    expect([...getDisabledKeys(stateOf({}, 0))]).toEqual([Key.Backspace, Key.Decimal]);
  });

  it('disables nothing while an amount without decimal is being typed', () => {
    expect(getDisabledKeys(stateOf({ majorAmount: '12' })).size).toBe(0);
    expect(getDisabledKeys(stateOf({ minorAmount: '3' })).size).toBe(0);
  });
});

describe('numberPadReducer', () => {
  it('replaces the whole state on SetAmount', () => {
    const next = stateOf({ majorAmount: '9' }, 0);

    expect(
      numberPadReducer(stateOf({ majorAmount: '1' }), {
        action: NumberPadReducerActionType.SetAmount,
        payload: next,
      }),
    ).toBe(next);
  });

  it('empties the number on ClearAmount, keeping the currency and decimals', () => {
    expect(
      numberPadReducer(stateOf({ majorAmount: '1', minorAmount: '5', hasDecimal: true }), {
        action: NumberPadReducerActionType.ClearAmount,
      }),
    ).toEqual(stateOf({}));
  });

  it('leaves the state alone for an unknown action', () => {
    const state = stateOf({ majorAmount: '1' });

    expect(
      numberPadReducer(state, { action: 'Unknown' } as unknown as NumberPadReducerAction),
    ).toBe(state);
  });

  describe('typing digits', () => {
    it('appends digits to the major amount', () => {
      expect(press(press(stateOf({}), Key[1]), Key[0]).numberPadNumber).toEqual({
        majorAmount: '10',
        minorAmount: '',
        hasDecimal: false,
      });
    });

    it('appends digits to the minor amount after the decimal', () => {
      expect(
        press(stateOf({ majorAmount: '1', hasDecimal: true }), Key[5]).numberPadNumber,
      ).toEqual({ majorAmount: '1', minorAmount: '5', hasDecimal: true });
    });

    it('ignores digits once the allowed decimals are used up', () => {
      const state = stateOf({ majorAmount: '1', minorAmount: '25', hasDecimal: true });

      expect(press(state, Key[9])).toBe(state);
    });

    // Pinned as-is: leading zeros are kept, so "0" then "5" reads "05".
    it('keeps a leading zero in the major amount', () => {
      expect(press(stateOf({ majorAmount: '0' }), Key[5]).numberPadNumber.majorAmount).toBe('05');
    });
  });

  describe('the decimal key', () => {
    it('starts the minor amount when decimals are allowed', () => {
      expect(press(stateOf({ majorAmount: '3' }), Key.Decimal).numberPadNumber).toEqual({
        majorAmount: '3',
        minorAmount: '',
        hasDecimal: true,
      });
    });

    it('does nothing when the currency has no decimals', () => {
      const state = stateOf({ majorAmount: '3' }, 0);

      expect(press(state, Key.Decimal)).toBe(state);
    });
  });

  describe('backspace', () => {
    it('removes the last minor digit first', () => {
      expect(
        press(stateOf({ majorAmount: '3', minorAmount: '45', hasDecimal: true }), Key.Backspace)
          .numberPadNumber,
      ).toEqual({ majorAmount: '3', minorAmount: '4', hasDecimal: true });
    });

    it('then removes the decimal point', () => {
      expect(
        press(stateOf({ majorAmount: '3', hasDecimal: true }), Key.Backspace).numberPadNumber,
      ).toEqual({ majorAmount: '3', minorAmount: '', hasDecimal: false });
    });

    it('then removes the last major digit', () => {
      expect(press(stateOf({ majorAmount: '34' }), Key.Backspace).numberPadNumber).toEqual({
        majorAmount: '3',
        minorAmount: '',
        hasDecimal: false,
      });
    });

    it('leaves an empty number empty', () => {
      expect(press(stateOf({}), Key.Backspace).numberPadNumber).toEqual(emptyNumber);
    });
  });

  describe('pasting', () => {
    it('takes a whole number as the major amount', () => {
      expect(paste(stateOf({ majorAmount: '1' }), 250).numberPadNumber).toEqual({
        majorAmount: '250',
        minorAmount: '',
        hasDecimal: false,
      });
    });

    it('rounds a fraction to the allowed decimals', () => {
      expect(paste(stateOf({}), 12.345).numberPadNumber).toEqual({
        majorAmount: '12',
        minorAmount: '35',
        hasDecimal: true,
      });
    });

    it('rounds a fraction to a whole number when no decimals are allowed', () => {
      expect(paste(stateOf({}, 0), 12.6).numberPadNumber).toEqual({
        majorAmount: '13',
        minorAmount: '',
        hasDecimal: false,
      });
    });

    it('keeps the currency and decimals allowed', () => {
      const next = paste(stateOf({}, 2), 1);

      expect(next.currency).toBe('DisplayCurrency');
      expect(next.numberOfDecimalsAllowed).toBe(2);
    });
  });
});

/**
 * A refused key must leave the state untouched: it is what keeps a refused press silent and
 * stops a held backspace at an empty amount.
 */
describe('isKeyAccepted', () => {
  const usd = (value: string): NumberPadReducerState => ({
    numberPadNumber: parseStringToNumberPad(value),
    numberOfDecimalsAllowed: 2,
    currency: WalletCurrency.Usd,
  });
  const sats = (value: string): NumberPadReducerState => ({
    ...usd(value),
    numberOfDecimalsAllowed: 0,
    currency: WalletCurrency.Btc,
  });
  const empty = { ...usd(''), numberPadNumber: emptyNumber };

  it.each([
    ['backspace on an empty amount', empty, Key.Backspace],
    ['a second decimal point', usd('1.'), Key.Decimal],
    ['a decimal point after its digits', usd('1.23'), Key.Decimal],
    ['a third decimal digit', usd('1.23'), Key[4]],
    ['a decimal point where none is allowed', sats('12'), Key.Decimal],
  ])('refuses %s', (_case, state, key) => {
    expect(isKeyAccepted(state, key)).toBe(false);
  });

  it.each([
    ['a digit on an empty amount', empty, Key[1]],
    ['backspace on a lone decimal point', usd('.'), Key.Backspace],
    ['backspace on a digit', usd('1'), Key.Backspace],
    ['a first decimal point', usd('1'), Key.Decimal],
    ['a second decimal digit', usd('1.2'), Key[3]],
  ])('accepts %s', (_case, state, key) => {
    expect(isKeyAccepted(state, key)).toBe(true);
  });
});
