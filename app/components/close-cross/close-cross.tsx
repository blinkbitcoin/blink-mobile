import { BlinkIcon } from '@app/components/atomic/blink-icon';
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

  return (
    <View style={styles.iconContainer}>
      <TouchableOpacity onPress={onPress}>
        <BlinkIcon name="close" size={72} color={color} />
      </TouchableOpacity>
    </View>
  );
};
