import { Text, useTheme } from '@rn-vui/themed';
import {
  getCountryCallingCode,
  type CountryCode as PhoneNumberCountryCode,
} from 'libphonenumber-js/mobile';
import type React from 'react';
import { type StyleProp, TouchableOpacity, type ViewStyle } from 'react-native';
import CountryPickerModal, {
  type CountryCode,
  DARK_THEME,
  DEFAULT_THEME,
  Flag,
} from 'react-native-country-picker-modal';

const FLAG_SIZE = 24;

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

  return (
    <CountryPickerModal
      key={countryListKey}
      {...LIBRARY_FLAG_DEFAULTS}
      theme={isDarkMode ? DARK_THEME : DEFAULT_THEME}
      countryCode={countryCode as CountryCode}
      countryCodes={countryCodes}
      onSelect={onSelect}
      onClose={onClose}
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
      filterProps={{ autoFocus: true }}
      withCallingCode={true}
    />
  );
};
