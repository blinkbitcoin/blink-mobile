import { BlinkIcon } from '@app/components/atomic/blink-icon';
import { useI18nContext } from '@app/i18n/i18n-react';
import { makeStyles } from '@rn-vui/themed';
import type * as React from 'react';
import { TouchableOpacity, View } from 'react-native';

const useStyles = makeStyles(() => ({
  iconContainer: {
    alignItems: 'flex-end',
    padding: 6,
    position: 'absolute',
    right: 8,
    top: 16,
  },
}));

type Props = {
  onPress: () => void;
  color: string;
};

export const CloseCross: React.FC<Props> = ({ onPress, color }) => {
  const styles = useStyles();
  const { LL } = useI18nContext();

  return (
    <View style={styles.iconContainer}>
      <TouchableOpacity onPress={onPress} accessibilityLabel={LL.common.close()}>
        <BlinkIcon name="close" size={72} color={color} />
      </TouchableOpacity>
    </View>
  );
};
