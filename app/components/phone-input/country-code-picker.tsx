import { Text, useTheme } from '@rn-vui/themed';
import {
  getCountryCallingCode,
  type CountryCode as PhoneNumberCountryCode,
} from 'libphonenumber-js/mobile';
import type React from 'react';
import { useEffect, useRef } from 'react';
import {
  Platform,
  type StyleProp,
  type TextInputInstance,
  type TextInputProps,
  TouchableOpacity,
  type ViewStyle,
} from 'react-native';
import CountryPickerModal, {
  type CountryCode,
  DARK_THEME,
  DEFAULT_THEME,
  Flag,
} from 'react-native-country-picker-modal';

const FLAG_SIZE = 24;

/**
 * The modal window slides in over `config_shortAnimTime` (200 ms), and it only gains
 * window focus some time after `onShow`. Focusing after the slide clears both.
 */
const ANDROID_FILTER_FOCUS_DELAY_MS = 300;

/**
 * The flag props, passed explicitly rather than left to the library's defaults. Version 2
 * declared them through `Component.defaultProps`, which React 19 no longer applies to
 * function components, so every one arrived undefined and the flags vanished without an
 * error: `Flag` returned null without `withFlagButton`, the country list dropped its flag
 * column without `withFlag`, and an unset `withEmoji` fetched flag images from a remote
 * host instead of using the emoji data the picker ships. Version 3 defaults them in its
 * parameters, but this component states what it needs, so a library default changing
 * again cannot take the flags away silently.
 */
const LIBRARY_FLAG_DEFAULTS = {
  withEmoji: true,
  withFlag: true,
} as const;

const FLAG_BUTTON_DEFAULTS = {
  withEmoji: true,
  withFlagButton: true,
} as const;

export type CountryCodePickerProps = {
  countryCode?: CountryCode;
  countryCodes: CountryCode[];
  onSelect: (country: { cca2: string }) => void;
  onClose?: () => void;
  buttonStyle?: StyleProp<ViewStyle>;
};

/**
 * The country code button and its picker, shared by every phone field. Callers supply
 * what genuinely differs between them, the selection handlers and the button style, and
 * never the flag configuration.
 */
export const CountryCodePicker: React.FC<CountryCodePickerProps> = ({
  countryCode,
  countryCodes,
  onSelect,
  onClose,
  buttonStyle,
}) => {
  const {
    theme: { mode: themeMode },
  } = useTheme();

  const isDarkMode = themeMode === 'dark';

  /**
   * The library reads the country list once, in an effect keyed on neither the list nor
   * the codes, and an empty list means every country. Mounting before the supported ones
   * have arrived would therefore leave the modal offering all of them for good, so the
   * list itself decides the identity of the subtree that reads it.
   */
  const countryListKey = countryCodes.join();

  /**
   * Android's Modal shows its window before it lets that window take focus, and
   * `autoFocus` fires during the show, so the search field gets focus while the keyboard
   * is refused and never opens. Even `onShow` comes too early: the window gains focus a
   * system round trip later, and until then the keyboard refuses the field, which keeps
   * the focus and never asks again. Gboard loses that race every time. On Android the
   * field is therefore focused a beat after `onShow`, once the window has settled. iOS
   * opens the keyboard on `autoFocus` as it is. The ref reaches the field because the
   * library spreads these props onto its input.
   */
  const filterRef = useRef<TextInputInstance>(null);
  const focusTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const cancelFilterFocus = () => clearTimeout(focusTimer.current);
  useEffect(() => cancelFilterFocus, []);

  const filterProps: TextInputProps & { ref: React.Ref<TextInputInstance> } = {
    ref: filterRef,
    autoFocus: Platform.OS !== 'android',
  };
  const modalProps = {
    onShow: () => {
      if (Platform.OS !== 'android') return;
      cancelFilterFocus();
      focusTimer.current = setTimeout(
        () => filterRef.current?.focus(),
        ANDROID_FILTER_FOCUS_DELAY_MS,
      );
    },
  };
  const handleClose = () => {
    cancelFilterFocus();
    onClose?.();
  };

  return (
    <CountryPickerModal
      key={countryListKey}
      {...LIBRARY_FLAG_DEFAULTS}
      theme={isDarkMode ? DARK_THEME : DEFAULT_THEME}
      countryCode={countryCode as CountryCode}
      countryCodes={countryCodes}
      onSelect={onSelect}
      onClose={handleClose}
      renderFlagButton={({ countryCode: buttonCountryCode, onOpen }) =>
        buttonCountryCode ? (
          <TouchableOpacity style={buttonStyle} onPress={onOpen}>
            <Flag {...FLAG_BUTTON_DEFAULTS} countryCode={buttonCountryCode} flagSize={FLAG_SIZE} />
            <Text type="p1">
              +{getCountryCallingCode(buttonCountryCode as PhoneNumberCountryCode)}
            </Text>
          </TouchableOpacity>
        ) : null
      }
      withCallingCodeButton={true}
      withFilter={true}
      filterProps={filterProps}
      modalProps={modalProps}
      withCallingCode={true}
    />
  );
};
