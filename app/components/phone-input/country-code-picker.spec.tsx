import { CountryCodePicker } from '@app/components/phone-input/country-code-picker';
import { fireEvent, render } from '@testing-library/react-native';
import type React from 'react';
import { Platform } from 'react-native';

const mockPicker = jest.fn();
const mockPickerMount = jest.fn();
const mockFlag = jest.fn();
const mockOnOpen = jest.fn();

/**
 * The library is stubbed on purpose. What once broke in production is the props contract
 * with it: in version 2 every flag prop arrived through `Component.defaultProps`, which
 * React 19 no longer applies to function components, so the flags disappeared without an
 * error. These assertions pin the props this component sends, so it never depends on the
 * library's defaults again.
 */
jest.mock('react-native-country-picker-modal', () => {
  const ReactActual = jest.requireActual('react');

  const CountryPickerMock = (props: Record<string, unknown>) => {
    mockPicker(props);
    /** Counts mounts rather than renders: an effect with no dependencies runs again only
     *  when this subtree is a new instance, which is exactly what the key has to force. */
    ReactActual.useEffect(() => {
      mockPickerMount();
    }, []);
    const renderFlagButton = props.renderFlagButton as (args: {
      countryCode?: string;
      onOpen: () => void;
    }) => React.ReactNode;
    return renderFlagButton({
      countryCode: props.countryCode as string | undefined,
      onOpen: mockOnOpen,
    });
  };

  return {
    __esModule: true,
    default: CountryPickerMock,
    Flag: (props: Record<string, unknown>) => {
      mockFlag(props);
      return ReactActual.createElement('Flag');
    },
    DARK_THEME: { name: 'dark' },
    DEFAULT_THEME: { name: 'light' },
  };
});

const mockThemeMode = jest.fn(() => 'dark');
jest.mock('@rn-vui/themed', () => ({
  ...jest.requireActual('@rn-vui/themed'),
  useTheme: () => ({ theme: { mode: mockThemeMode() } }),
}));

const pickerElement = (overrides: Partial<React.ComponentProps<typeof CountryCodePicker>> = {}) => (
  <CountryCodePicker
    countryCode={'SV' as never}
    countryCodes={['SV', 'US'] as never}
    onSelect={jest.fn()}
    {...overrides}
  />
);

const renderPicker = async (
  overrides: Partial<React.ComponentProps<typeof CountryCodePicker>> = {},
) => render(pickerElement(overrides));

describe('CountryCodePicker', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockThemeMode.mockReturnValue('dark');
  });

  it('asks the picker for its flags explicitly', async () => {
    await renderPicker();

    const [pickerProps] = mockPicker.mock.calls[0];
    expect(pickerProps.withEmoji).toBe(true);
    expect(pickerProps.withFlag).toBe(true);
  });

  it('asks the flag button for the props it needs to render at all', async () => {
    await renderPicker();

    const [flagProps] = mockFlag.mock.calls[0];
    expect(flagProps.withFlagButton).toBe(true);
    expect(flagProps.withEmoji).toBe(true);
    expect(flagProps.countryCode).toBe('SV');
    expect(flagProps.flagSize).toBe(24);
  });

  it('shows the calling code of the selected country', async () => {
    const { getByText } = await renderPicker();

    expect(getByText('+503')).toBeTruthy();
  });

  it('shows the calling code of another country', async () => {
    const { getByText } = await renderPicker({ countryCode: 'US' as never });

    expect(getByText('+1')).toBeTruthy();
  });

  it('renders no button until the picker resolves a country', async () => {
    const { queryByText } = await renderPicker({ countryCode: undefined });

    expect(queryByText('+503')).toBeNull();
    expect(mockFlag).not.toHaveBeenCalled();
  });

  it('opens the picker when the button is pressed', async () => {
    const { getByText } = await renderPicker();

    await fireEvent.press(getByText('+503'));

    expect(mockOnOpen).toHaveBeenCalledTimes(1);
  });

  it("hands the caller's selection and close handlers to the picker", async () => {
    const onSelect = jest.fn();
    const onClose = jest.fn();
    await renderPicker({ onSelect, onClose });

    const [pickerProps] = mockPicker.mock.calls[0];
    expect(pickerProps.onSelect).toBe(onSelect);
    pickerProps.onClose();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(pickerProps.countryCodes).toEqual(['SV', 'US']);
  });

  it('applies the button style the caller supplies', async () => {
    const buttonStyle = { backgroundColor: 'rebeccapurple' };
    const { container } = await renderPicker({ buttonStyle });

    // TouchableOpacity renders one host View, merging its resting opacity into the style.
    const buttons = container.queryAll((node) => node.type === 'View');
    expect(buttons).toHaveLength(1);
    expect(buttons[0].props.style).toEqual({ ...buttonStyle, opacity: 1 });
  });

  it('keeps the picker filterable, which is how a country is found at all', async () => {
    await renderPicker();

    const [pickerProps] = mockPicker.mock.calls[0];
    expect(pickerProps.withFilter).toBe(true);
    expect(pickerProps.withCallingCode).toBe(true);
    expect(pickerProps.withCallingCodeButton).toBe(true);
  });

  describe('opening the keyboard with the picker', () => {
    const originalOS = Platform.OS;
    const setOS = (os: typeof Platform.OS) =>
      Object.defineProperty(Platform, 'OS', { value: os, configurable: true });

    beforeEach(() => jest.useFakeTimers());
    afterEach(() => {
      jest.useRealTimers();
      setOS(originalOS);
    });

    it('autofocuses the search field on iOS, where that opens the keyboard', async () => {
      setOS('ios');
      await renderPicker();

      const [pickerProps] = mockPicker.mock.calls[0];
      expect(pickerProps.filterProps.autoFocus).toBe(true);
    });

    describe('on Android', () => {
      beforeEach(() => setOS('android'));

      it('focuses the search field only once the shown modal has settled', async () => {
        await renderPicker();

        const [pickerProps] = mockPicker.mock.calls[0];
        /** Autofocus lands while Android's modal window still refuses focus, which takes
         *  the focus but never opens the keyboard. */
        expect(pickerProps.filterProps.autoFocus).toBe(false);

        const focus = jest.fn();
        pickerProps.filterProps.ref.current = { focus };
        pickerProps.modalProps.onShow();

        /** `onShow` still comes before the window has focus, and Gboard refuses the
         *  keyboard to a field focused that early. */
        expect(focus).not.toHaveBeenCalled();

        jest.advanceTimersByTime(300);
        expect(focus).toHaveBeenCalledTimes(1);
      });

      it('drops the pending focus when the picker closes first', async () => {
        await renderPicker();

        const [pickerProps] = mockPicker.mock.calls[0];
        const focus = jest.fn();
        pickerProps.filterProps.ref.current = { focus };
        pickerProps.modalProps.onShow();
        pickerProps.onClose();

        jest.advanceTimersByTime(300);
        expect(focus).not.toHaveBeenCalled();
      });
    });

    it('leaves iOS focus to autofocus rather than focusing twice', async () => {
      setOS('ios');
      await renderPicker();

      const [pickerProps] = mockPicker.mock.calls[0];
      const focus = jest.fn();
      pickerProps.filterProps.ref.current = { focus };
      pickerProps.modalProps.onShow();
      jest.runAllTimers();

      expect(focus).not.toHaveBeenCalled();
    });
  });

  it('rebuilds the picker when the supported countries finally arrive', async () => {
    const { rerender } = await renderPicker({ countryCodes: [] as never });
    expect(mockPickerMount).toHaveBeenCalledTimes(1);

    await rerender(pickerElement());

    /** A fresh mount is the point: the library reads its country list once, so reusing the
     *  instance would keep offering every country instead of the supported ones. */
    expect(mockPickerMount).toHaveBeenCalledTimes(2);
    expect(mockPicker.mock.calls.at(-1)?.[0].countryCodes).toEqual(['SV', 'US']);
  });

  it('keeps the picker it already built when only the selected country changes', async () => {
    const { rerender } = await renderPicker();
    expect(mockPickerMount).toHaveBeenCalledTimes(1);

    await rerender(pickerElement({ countryCode: 'US' as never }));

    /** The list is what the key answers to. Remounting on anything else would throw away
     *  the modal's own state, including the filter text, while it is open. */
    expect(mockPickerMount).toHaveBeenCalledTimes(1);
    expect(mockPicker.mock.calls.at(-1)?.[0].countryCode).toBe('US');
  });

  it('follows the app theme into the picker', async () => {
    await renderPicker();
    expect(mockPicker.mock.calls[0][0].theme).toEqual({ name: 'dark' });

    jest.clearAllMocks();
    mockThemeMode.mockReturnValue('light');
    await renderPicker();

    expect(mockPicker.mock.calls[0][0].theme).toEqual({ name: 'light' });
  });
});
