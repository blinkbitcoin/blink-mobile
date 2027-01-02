import { NavigationContext } from '@react-navigation/native';
import { useTheme } from '@rn-vui/themed';
import * as React from 'react';
import { KeyboardAvoidingView, StatusBar, View } from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';
import { type Edge, SafeAreaView } from 'react-native-safe-area-context';

import { isIos } from '../../utils/helper';
import { isNonScrolling, offsets, presets } from './screen.presets';
import type { ScreenProps } from './screen.props';

/**
 * React Native's StatusBar applies the most recently mounted entry, and tab and stack
 * screens stay mounted once they lose focus. A screen that has gone to the background
 * would keep its bar style on top of the one in front, so only the focused screen renders
 * an entry. Outside a navigator there is nothing to lose focus to.
 */
const useIsScreenFocused = (): boolean => {
  const navigation = React.useContext(NavigationContext);

  /** The store re-reads focus once subscribed, so a focus that lands before the listeners
   *  attach is still picked up. */
  const subscribe = React.useCallback(
    (onChange: () => void) => {
      if (!navigation) return () => {};
      const unsubscribeFocus = navigation.addListener('focus', onChange);
      const unsubscribeBlur = navigation.addListener('blur', onChange);
      return () => {
        unsubscribeFocus();
        unsubscribeBlur();
      };
    },
    [navigation],
  );

  return React.useSyncExternalStore(subscribe, () => navigation?.isFocused() ?? true);
};

function ScreenWithoutScrolling(props: ScreenProps) {
  const {
    theme: { mode, colors },
  } = useTheme();

  const statusBarContent = mode === 'light' ? 'dark-content' : 'light-content';
  const isFocused = useIsScreenFocused();

  const preset = presets.fixed;
  const style = props.style || {};
  const backgroundStyle = props.backgroundColor
    ? { backgroundColor: props.backgroundColor }
    : { backgroundColor: colors.backgroundDefault };

  const Wrapper = props.unsafe ? View : SafeAreaView;

  const edges: Edge[] | undefined = props.unsafe
    ? undefined
    : (props.edges ??
      (props.headerShown === false
        ? ['top', 'left', 'right', 'bottom']
        : ['left', 'right', 'bottom']));

  return (
    <KeyboardAvoidingView
      style={[preset.outer, backgroundStyle]}
      behavior={isIos || props.avoidKeyboardOnAndroid ? 'padding' : undefined}
      enabled={props.avoidKeyboardEnabled ?? true}
      keyboardVerticalOffset={
        props.keyboardVerticalOffset ?? offsets[props.keyboardOffset || 'none']
      }
    >
      {isFocused && <StatusBar barStyle={props.statusBar || statusBarContent} />}
      <Wrapper style={[preset.inner, style]} edges={edges}>
        {props.children}
      </Wrapper>
    </KeyboardAvoidingView>
  );
}

function ScreenWithScrolling(props: ScreenProps) {
  const {
    theme: { mode, colors },
  } = useTheme();

  const statusBarContent = mode === 'light' ? 'dark-content' : 'light-content';
  const isFocused = useIsScreenFocused();

  const preset = presets.scroll;
  const style = props.style || {};
  const backgroundStyle = props.backgroundColor
    ? { backgroundColor: props.backgroundColor }
    : { backgroundColor: colors.backgroundDefault };
  const Wrapper = props.unsafe ? View : SafeAreaView;

  const edges: Edge[] | undefined = props.unsafe
    ? undefined
    : (props.edges ??
      (props.headerShown === false
        ? ['top', 'left', 'right', 'bottom']
        : ['left', 'right', 'bottom']));

  return (
    <KeyboardAvoidingView
      style={[preset.outer, backgroundStyle]}
      behavior={isIos || props.avoidKeyboardOnAndroid ? 'padding' : undefined}
      enabled={props.avoidKeyboardEnabled ?? true}
      keyboardVerticalOffset={
        props.keyboardVerticalOffset ?? offsets[props.keyboardOffset || 'none']
      }
    >
      {isFocused && <StatusBar barStyle={props.statusBar || statusBarContent} />}
      <Wrapper style={[preset.outer, backgroundStyle]} edges={edges}>
        <ScrollView
          {...props}
          style={[preset.outer, backgroundStyle]}
          contentContainerStyle={[preset.inner, style]}
          keyboardShouldPersistTaps={props.keyboardShouldPersistTaps}
        >
          {props.children}
        </ScrollView>
      </Wrapper>
    </KeyboardAvoidingView>
  );
}

/**
 * The starting component on every screen in the app.
 *
 * @param props The screen props
 */
export const Screen: React.FC<ScreenProps> = (props) => {
  if (isNonScrolling(props.preset)) {
    return <ScreenWithoutScrolling {...props} />;
  }
  return <ScreenWithScrolling {...props} />;
};
