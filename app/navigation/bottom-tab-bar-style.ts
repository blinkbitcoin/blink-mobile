import { radius } from '@app/rne-theme/radius';
import { makeStyles } from '@rn-vui/themed';
import React from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** The bar's own height. The home indicator is cleared below it. */
export const BAR_HEIGHT = 73;

/** The tab content: the 32dp icon circle, a 5dp gap and the 13dp label line. */
const CONTENT_HEIGHT = 50;

/**
 * Each tab's button already pads its content by 5 at the top, so the bar adds the rest of
 * the space that centres the content: 11.5 above it and 11.5 below. The border is drawn
 * inside that space, so it never moves the content.
 */
const TAB_BUTTON_PADDING = 5;
const BORDER_WIDTH = 1;
const PADDING_TOP = (BAR_HEIGHT - CONTENT_HEIGHT) / 2 - TAB_BUTTON_PADDING - BORDER_WIDTH;

/**
 * The tab bar's style, as a hook rather than an expression written inline in
 * `Tab.Navigator`'s `screenOptions`.
 *
 * A screen that hides the bar has to be able to put it back exactly as it was,
 * and `navigation.setOptions` merges over the navigator's `screenOptions`
 * rather than falling back to them: clearing the key restores a bar with no
 * style at all, not the default one. So both sides read the default from here.
 *
 * `overContent` lays the bar over the screen instead of below it, so the screen runs to
 * the bottom edge and shows in the bar's rounded top corners. The screen then has to keep
 * its own controls clear of the bar.
 *
 * @see `map-component`, which hides the bar while a place is being added.
 */
export const useBottomTabBarStyle = ({
  overContent = false,
}: {
  overContent?: boolean;
} = {}): StyleProp<ViewStyle> => {
  const styles = useStyles();
  const insets = useSafeAreaInsets();

  // Stable across renders: the map screen restores the bar from an effect, and
  // a fresh array every render would re-run it every render.
  return React.useMemo(
    () => [
      styles.bar,
      { height: BAR_HEIGHT + insets.bottom, paddingBottom: insets.bottom },
      overContent && styles.overContent,
    ],
    [styles.bar, styles.overContent, insets.bottom, overContent],
  );
};

const useStyles = makeStyles(({ colors }) => ({
  bar: {
    paddingTop: PADDING_TOP,
    paddingHorizontal: 10,
    backgroundColor: colors.backgroundDefault,
    // A top-only border thins out to nothing around the corners. Side borders let it
    // follow the whole curve, and the bar reaches 1dp past each screen edge so they stay
    // off screen.
    borderTopWidth: BORDER_WIDTH,
    borderLeftWidth: BORDER_WIDTH,
    borderRightWidth: BORDER_WIDTH,
    borderColor: colors.neutral,
    marginHorizontal: -BORDER_WIDTH,
    // The card radius: the bar reads as the top of a sheet.
    borderTopLeftRadius: radius.default,
    borderTopRightRadius: radius.default,
    // No shadow: the navigator gives the bar an Android elevation of its own.
    elevation: 0,
  },
  // The navigator pins an absolute bar to the bottom, left and right edges itself.
  overContent: {
    position: 'absolute',
  },
}));
