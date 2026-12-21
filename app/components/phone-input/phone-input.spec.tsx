import { PhoneInput } from '@app/components/phone-input/phone-input';
import TypesafeI18n from '@app/i18n/i18n-react';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { createTheme, ThemeProvider } from '@rn-vui/themed';
import { act, fireEvent, render } from '@testing-library/react-native';
import type React from 'react';
import { type StyleProp, StyleSheet, TextInput, type ViewStyle } from 'react-native';

const mockCountryCodePicker = jest.fn();
jest.mock('@app/components/phone-input/country-code-picker', () => ({
  CountryCodePicker: (props: Record<string, unknown>) => {
    mockCountryCodePicker(props);
    return null;
  },
}));

const mockDeviceLocation = jest.fn();
jest.mock('@app/hooks/use-device-location', () => ({
  __esModule: true,
  default: () => mockDeviceLocation(),
}));

const mockSupportedCountries = jest.fn();
jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useSupportedCountriesQuery: () => mockSupportedCountries(),
}));

loadLocale('en');

/** The theme and translations are all it needs: every data source PhoneInput reads is
 *  mocked above, and the full screen context would spin up providers that log act
 *  warnings for no gain here. */
const renderInput = async (node: React.ReactElement) =>
  render(
    <TypesafeI18n locale="en">
      <ThemeProvider theme={createTheme({})}>{node}</ThemeProvider>
    </TypesafeI18n>,
  );

/** What `disabledInput` amounts to in the stylesheet, which is all a caller can observe. */
const DIMMED_STYLE = { opacity: 0.6 };

/** Records the style props PhoneInput hands the themed Input, which still renders. */
const mockThemedInputProps = jest.fn();
jest.mock('@rn-vui/themed', () => {
  const ReactActual = jest.requireActual<typeof import('react')>('react');
  const actual = jest.requireActual<typeof import('@rn-vui/themed')>('@rn-vui/themed');
  const Input = ReactActual.forwardRef((props: Record<string, unknown>, ref) => {
    mockThemedInputProps(props);
    return ReactActual.createElement(actual.Input as React.ElementType, { ...props, ref });
  });
  return { ...actual, Input };
});

const themedInputProps = (): {
  containerStyle: StyleProp<ViewStyle>;
  inputContainerStyle: StyleProp<ViewStyle>;
} => mockThemedInputProps.mock.lastCall?.[0];

describe('PhoneInput', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockDeviceLocation.mockReturnValue({ countryCode: 'SV', loading: false });
    mockSupportedCountries.mockReturnValue({
      data: { globals: { supportedCountries: [{ id: 'SV' }, { id: 'US' }] } },
    });
  });

  it('delegates the country button to the shared picker', async () => {
    await renderInput(<PhoneInput value="" onChangeText={jest.fn()} />);

    expect(mockCountryCodePicker).toHaveBeenCalled();
    const [props] = mockCountryCodePicker.mock.calls.at(-1) ?? [];
    expect(props.countryCode).toBe('SV');
    expect(props.countryCodes).toEqual(['SV', 'US']);
  });

  it('hands the picker an empty country list until the query answers', async () => {
    mockSupportedCountries.mockReturnValue({ data: undefined });

    await renderInput(<PhoneInput value="" onChangeText={jest.fn()} />);

    const [props] = mockCountryCodePicker.mock.calls.at(-1) ?? [];
    expect(props.countryCodes).toEqual([]);
  });

  it('shows the skeleton instead of the picker while the location resolves', async () => {
    mockDeviceLocation.mockReturnValue({ countryCode: undefined, loading: true });

    await renderInput(<PhoneInput value="" onChangeText={jest.fn()} />);

    expect(mockCountryCodePicker).not.toHaveBeenCalled();
  });

  it("leaves the row's free space to the phone field, not to the country button", async () => {
    await renderInput(<PhoneInput value="" onChangeText={jest.fn()} />);

    /** The phone auth screens each grew their own copy of this button and ended up with
     *  two halves fighting over the row, which left the number unreadably narrow. This
     *  copy never had the defect, so the test guards it forward rather than proving a
     *  fix: exactly one of the two may grow, and here it is the field. */
    const [props] = mockCountryCodePicker.mock.calls.at(-1) ?? [];
    const button = StyleSheet.flatten(props.buttonStyle as StyleProp<ViewStyle>);
    if (!button) throw new Error('CountryCodePicker received no buttonStyle');
    expect(button.flex).toBeUndefined();
    expect(button.flexGrow).toBeUndefined();
    expect(button.width).toBeUndefined();
    expect(button.flexBasis).toBeUndefined();

    const field = StyleSheet.flatten(themedInputProps().containerStyle);
    expect(field?.flex).toBe(1);
  });

  it('dims both halves of the field when the caller disables it', async () => {
    await renderInput(<PhoneInput value="" isDisabled={true} onChangeText={jest.fn()} />);

    const [props] = mockCountryCodePicker.mock.calls.at(-1) ?? [];
    expect(props.buttonStyle).toContainEqual(DIMMED_STYLE);
    expect(themedInputProps().inputContainerStyle).toContainEqual(DIMMED_STYLE);
  });

  it('reports the country and the formatted number to its caller', async () => {
    const onChangeInfo = jest.fn();

    await renderInput(
      <PhoneInput value="78662557" onChangeText={jest.fn()} onChangeInfo={onChangeInfo} />,
    );

    expect(onChangeInfo).toHaveBeenCalledWith(
      expect.objectContaining({
        countryCode: 'SV',
        countryCallingCode: '503',
        rawPhoneNumber: '78662557',
      }),
    );
  });

  it('reports nothing while there is no country to report', async () => {
    mockDeviceLocation.mockReturnValue({ countryCode: undefined, loading: false });
    const onChangeInfo = jest.fn();

    await renderInput(<PhoneInput value="" onChangeText={jest.fn()} onChangeInfo={onChangeInfo} />);

    expect(onChangeInfo).toHaveBeenCalledWith(null);
  });

  it('adopts the country the user picks', async () => {
    const onChangeInfo = jest.fn();
    await renderInput(<PhoneInput value="" onChangeText={jest.fn()} onChangeInfo={onChangeInfo} />);

    const [props] = mockCountryCodePicker.mock.calls.at(-1) ?? [];
    await act(() => {
      (props.onSelect as (country: { cca2: string }) => void)({ cca2: 'US' });
    });

    expect(onChangeInfo).toHaveBeenLastCalledWith(
      expect.objectContaining({ countryCode: 'US', countryCallingCode: '1' }),
    );
  });

  const expectRefocus = async (handler: 'onClose' | 'onSelect', delay: number) => {
    jest.useFakeTimers();
    const focus = jest.spyOn(TextInput.prototype, 'focus');
    try {
      await renderInput(<PhoneInput value="" onChangeText={jest.fn()} />);
      const [props] = mockCountryCodePicker.mock.calls.at(-1) ?? [];
      focus.mockClear();

      await act(() => {
        (props[handler] as (arg?: unknown) => void)({ cca2: 'US' });
        jest.advanceTimersByTime(delay);
      });

      expect(focus).toHaveBeenCalledTimes(1);
    } finally {
      focus.mockRestore();
      jest.useRealTimers();
    }
  };

  it('returns focus to the field after the picker closes', async () => {
    await expectRefocus('onClose', 300);
  });

  it('returns focus to the field after a country is chosen', async () => {
    await expectRefocus('onSelect', 100);
  });

  it('adopts the country of a number typed with its international prefix', async () => {
    const onChangeText = jest.fn();
    const onChangeInfo = jest.fn();
    const { getByTestId } = await renderInput(
      <PhoneInput value="" onChangeText={onChangeText} onChangeInfo={onChangeInfo} />,
    );

    await fireEvent.changeText(getByTestId('telephoneNumber'), '+14155552671');

    expect(onChangeText).toHaveBeenCalledWith('+14155552671');
    expect(onChangeInfo).toHaveBeenLastCalledWith(expect.objectContaining({ countryCode: 'US' }));
  });

  it('adopts the country of a number it is handed already written', async () => {
    const onChangeInfo = jest.fn();

    await renderInput(
      <PhoneInput value="+14155552671" onChangeText={jest.fn()} onChangeInfo={onChangeInfo} />,
    );

    /** The number outranks the location here: a US number reached the field while the
     *  device says SV, and the country has to follow the number. */
    expect(onChangeInfo).toHaveBeenLastCalledWith(
      expect.objectContaining({ countryCode: 'US', countryCallingCode: '1' }),
    );
  });

  it("leaves a handed-in number's country alone when the caller pins the country", async () => {
    const onChangeInfo = jest.fn();

    await renderInput(
      <PhoneInput
        value="+14155552671"
        keepCountryCode={true}
        onChangeText={jest.fn()}
        onChangeInfo={onChangeInfo}
      />,
    );

    expect(onChangeInfo).toHaveBeenLastCalledWith(expect.objectContaining({ countryCode: 'SV' }));
  });

  it('keeps the chosen country when the caller pins it', async () => {
    const onChangeInfo = jest.fn();
    const { getByTestId } = await renderInput(
      <PhoneInput
        value=""
        keepCountryCode={true}
        onChangeText={jest.fn()}
        onChangeInfo={onChangeInfo}
      />,
    );

    await fireEvent.changeText(getByTestId('telephoneNumber'), '+14155552671');

    expect(onChangeInfo).toHaveBeenLastCalledWith(expect.objectContaining({ countryCode: 'SV' }));
  });

  it('keeps the detected country while the typed number names none', async () => {
    const onChangeText = jest.fn();
    const onChangeInfo = jest.fn();
    const { getByTestId } = await renderInput(
      <PhoneInput value="" onChangeText={onChangeText} onChangeInfo={onChangeInfo} />,
    );

    await fireEvent.changeText(getByTestId('telephoneNumber'), '7');

    expect(onChangeText).toHaveBeenCalledWith('7');
    expect(onChangeInfo).toHaveBeenLastCalledWith(expect.objectContaining({ countryCode: 'SV' }));
  });

  it("paints both halves with the caller's background colour", async () => {
    await renderInput(<PhoneInput value="" bgColor="#123456" onChangeText={jest.fn()} />);

    const [props] = mockCountryCodePicker.mock.calls.at(-1) ?? [];
    expect(StyleSheet.flatten(props.buttonStyle as StyleProp<ViewStyle>)).toEqual(
      expect.objectContaining({ backgroundColor: '#123456' }),
    );
    expect(StyleSheet.flatten(themedInputProps().inputContainerStyle)).toEqual(
      expect.objectContaining({ backgroundColor: '#123456' }),
    );
  });
});
