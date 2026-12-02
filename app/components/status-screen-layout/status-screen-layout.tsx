import { makeStyles } from '@rn-vui/themed';
import type React from 'react';
import { View } from 'react-native';

import { BlinkIcon, type IconNamesType } from '../atomic/blink-icon';

type StatusScreenLayoutProps = {
  icon: IconNamesType;
  iconSize?: number;
  iconColor?: string;
  iconBackgroundColor?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
};

export const StatusScreenLayout: React.FC<StatusScreenLayoutProps> = ({
  icon,
  iconSize = 72,
  iconColor,
  iconBackgroundColor = 'transparent',
  children,
  footer,
}) => {
  const styles = useStyles({ iconBackgroundColor });

  return (
    <View style={styles.container}>
      <View style={styles.content}>
        <View style={styles.iconCircle}>
          <BlinkIcon name={icon} size={iconSize} color={iconColor} />
        </View>
        {children}
      </View>
      {footer ? <View style={styles.footer}>{footer}</View> : null}
    </View>
  );
};

type StyleProps = {
  iconBackgroundColor: string;
};

const useStyles = makeStyles((_theme, { iconBackgroundColor }: StyleProps) => ({
  container: {
    flex: 1,
    justifyContent: 'space-between',
  },
  content: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 40,
    gap: 26,
  },
  iconCircle: {
    padding: 10,
    borderRadius: 59,
    backgroundColor: iconBackgroundColor,
  },
  footer: {
    paddingHorizontal: 20,
    paddingBottom: 20,
    paddingTop: 10,
  },
}));
