import { fonts } from '@app/rne-theme/fonts';
import { labelledTestProps } from '@app/utils/testProps';
import { TouchableHighlight } from '@app/utils/touchable-wrapper';
import { Button, type ButtonProps, makeStyles, useTheme } from '@rn-vui/themed';
import type { FunctionComponent, PropsWithChildren } from 'react';

import { BlinkIcon, type IconNamesType } from '../blink-icon';

declare module '@rn-vui/themed' {
  interface ButtonProps {
    underlayColor?: string;
  }
}

type BlinkSecondaryButtonProps = PropsWithChildren<ButtonProps> & {
  iconName?: IconNamesType;
  grey?: boolean;
};

export const BlinkSecondaryButton: FunctionComponent<BlinkSecondaryButtonProps> = (props) => {
  const { iconName, grey, ...remainingProps } = props;
  const {
    theme: { colors },
  } = useTheme();
  const styles = useStyles(props);

  const icon = iconName ? (
    <BlinkIcon
      accessible={false}
      name={iconName}
      size={18}
      color={grey ? colors.textDisabled : colors.accent}
      style={styles.iconStyle}
    />
  ) : null;

  return (
    <Button
      {...(typeof props.title === 'string' ? labelledTestProps(props.title) : {})}
      {...remainingProps}
      underlayColor={colors.transparent}
      activeOpacity={0.7}
      {...(icon ? { icon } : {})}
      TouchableComponent={TouchableHighlight}
      buttonStyle={styles.buttonStyle}
      disabledStyle={styles.disabledStyle}
      titleStyle={[styles.buttonTitleStyle, props.titleStyle]}
      disabledTitleStyle={[styles.disabledTitleStyle, props.disabledTitleStyle]}
      loadingProps={{
        color: colors.accent,
      }}
    />
  );
};

const useStyles = makeStyles(({ colors }, props: BlinkSecondaryButtonProps) => ({
  disabledStyle: {
    opacity: 0.35,
    backgroundColor: colors.transparent,
  },
  buttonStyle: {
    backgroundColor: colors.transparent,
  },
  buttonTitleStyle: {
    color: props.grey ? colors.textDisabled : colors.accent,
    fontSize: 20,
    lineHeight: 24,
    fontFamily: fonts.bold,
  },
  disabledTitleStyle: {
    color: props.grey ? colors.textDisabled : colors.accent,
  },
  iconStyle: {
    marginRight: props.iconPosition === 'right' ? 0 : 10,
    marginLeft: props.iconPosition === 'left' ? 0 : 10,
  },
}));
