import { BlinkIcon } from '@app/components/atomic/blink-icon';
import { fonts } from '@app/rne-theme/fonts';
import { radius } from '@app/rne-theme/radius';
import { labelledTestProps } from '@app/utils/testProps';
import { TouchableHighlight } from '@app/utils/touchable-wrapper';

import { Button, type ButtonProps, makeStyles } from '@rn-vui/themed';
import type { FC, PropsWithChildren } from 'react';

export const TelegramLoginButton: FC<PropsWithChildren<ButtonProps>> = (props) => {
  const styles = useStyles();

  const icon = (
    <BlinkIcon
      accessible={false}
      name="telegram"
      size={26}
      color={styles.titleStyle.color}
      style={styles.iconStyle}
    />
  );

  return (
    <Button
      {...(typeof props.title === 'string' ? labelledTestProps(props.title) : {})}
      activeOpacity={0.85}
      TouchableComponent={TouchableHighlight}
      icon={icon}
      iconRight={false}
      buttonStyle={[styles.buttonStyle, props.buttonStyle]}
      titleStyle={[styles.titleStyle, props.titleStyle]}
      disabled={props.loading}
      disabledStyle={styles.disabledStyle}
      disabledTitleStyle={styles.disabledTitleStyle}
      {...props}
    />
  );
};

const useStyles = makeStyles(({ colors }) => ({
  buttonStyle: {
    minHeight: 50,
    backgroundColor: '#229ED9',
    borderRadius: radius.default,
    paddingHorizontal: 16,
  },
  titleStyle: {
    fontSize: 20,
    lineHeight: 24,
    fontFamily: fonts.bold,
    color: colors.backgroundDefault,
  },
  disabledTitleStyle: {
    color: colors.textDisabled,
  },
  disabledStyle: {
    opacity: 1,
    backgroundColor: '#A1CFE6',
  },
  iconStyle: {
    marginRight: 10,
  },
}));
