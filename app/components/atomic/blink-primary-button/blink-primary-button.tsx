import { fonts } from '@app/rne-theme/fonts';
import { labelledTestProps } from '@app/utils/testProps';
import { TouchableHighlight } from '@app/utils/touchable-wrapper';
import { Button, type ButtonProps, makeStyles, useTheme } from '@rn-vui/themed';
import type { FC, PropsWithChildren, Ref } from 'react';
import type { HostInstance } from 'react-native';

type BlinkPrimaryButtonProps = PropsWithChildren<ButtonProps> & {
  /** The button's native pressable, e.g. to move screen reader focus to it. */
  pressableRef?: Ref<HostInstance>;
};

export const BlinkPrimaryButton: FC<BlinkPrimaryButtonProps> = ({ pressableRef, ...props }) => {
  const styles = useStyles();
  const {
    theme: { colors },
  } = useTheme();
  // RNE hands its unknown props to the touchable, which passes this one on as its ref.
  const touchableProps = pressableRef ? { hostRef: pressableRef } : {};

  const a11yName =
    props.accessibilityLabel ?? (typeof props.title === 'string' ? props.title : undefined);

  return (
    <Button
      {...(a11yName ? labelledTestProps(a11yName) : {})}
      activeOpacity={0.85}
      TouchableComponent={TouchableHighlight}
      // The library hardcodes a white spinner for solid buttons. In dark theme
      // the title on the orange fill is black, so the spinner drifted from the
      // text it stands in for. Track the title's colour instead.
      loadingProps={{ color: colors.textOnAccent }}
      buttonStyle={styles.buttonStyle}
      titleStyle={styles.titleStyle}
      disabledStyle={styles.disabledStyle}
      disabledTitleStyle={styles.disabledTitleStyle}
      {...touchableProps}
      {...props}
    />
  );
};

const useStyles = makeStyles(({ colors }) => ({
  titleStyle: {
    flexGrow: 1,
    fontFamily: fonts.bold,
    fontSize: 20,
    lineHeight: 24,
    color: colors.textOnAccent,
  },
  disabledTitleStyle: {
    color: colors.textOnAccentDisabled,
  },
  buttonStyle: {
    minHeight: 50,
    backgroundColor: colors.accent,
  },
  // Translucent by design: the surface a sticky button sits on is responsible
  // for painting itself, so nothing can show through the button.
  disabledStyle: {
    opacity: 0.5,
    backgroundColor: colors.accent,
  },
}));
