import { makeStyles } from '@rn-vui/themed';
import type React from 'react';
import { View } from 'react-native';

/** The icon box: the selected circle's size, and the size the navigator gives the icon. */
export const TAB_ICON_BOX = 32;

type TabBarIconProps = {
  focused: boolean;
  children: React.ReactNode;
};

/**
 * A tab's icon, on a circle while its tab is selected.
 *
 * The navigator draws every icon twice, a focused copy over an unfocused one, and fades
 * between them. Only the focused copy carries the circle, so it appears and goes with the
 * selection, and the icon sits at the same place in both copies.
 */
export const TabBarIcon: React.FC<TabBarIconProps> = ({ focused, children }) => {
  const styles = useStyles();

  return <View style={[styles.box, focused && styles.selected]}>{children}</View>;
};

const useStyles = makeStyles(({ colors }) => ({
  box: {
    width: TAB_ICON_BOX,
    height: TAB_ICON_BOX,
    borderRadius: TAB_ICON_BOX / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selected: {
    backgroundColor: colors.surfaceInteractive,
  },
}));
