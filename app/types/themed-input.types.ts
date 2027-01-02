import type { InputProps } from '@rn-vui/base';
import type { PropsWithChildren } from 'react';
import type { TextInputInstance } from 'react-native';

/**
 * Workaround for the `@rn-vui/themed` Input ref typing bug: `withTheme(Input)`
 * exposes an impossible ref intersection that this type satisfies at compile
 * time. At runtime `ref.current` is the native `TextInput` instance.
 *
 * Refs:
 * - https://github.com/react-native-elements/react-native-elements/issues/3202
 * - https://github.com/react-native-elements/react-native-elements/issues/4032
 */
export type InputRef = TextInputInstance & PropsWithChildren<InputProps>;
