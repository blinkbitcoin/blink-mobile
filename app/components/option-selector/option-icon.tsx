import { makeStyles, useTheme } from '@rn-vui/themed';
import { View } from 'react-native';
import { BlinkIcon, type IconNamesType } from '../atomic/blink-icon';

export const OptionIcon = ({ icon, isSelected }: { icon?: IconNamesType; isSelected: boolean }) => {
  const styles = useStyles();
  const {
    theme: { colors },
  } = useTheme();

  if (icon) {
    return (
      <View style={styles.iconContainer}>
        <BlinkIcon
          accessible={false}
          name={icon}
          size={24}
          color={isSelected ? colors.accent : colors.textDisabled}
        />
      </View>
    );
  }
};

const useStyles = makeStyles(() => ({
  iconContainer: {
    marginLeft: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
}));
