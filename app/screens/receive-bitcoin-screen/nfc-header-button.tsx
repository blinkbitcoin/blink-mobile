import { CustomIcon } from '@app/components/custom-icon';
import { headerRightNoGlass, noHeaderRight } from '@app/components/header-no-glass';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import { testProps } from '@app/utils/testProps';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { makeStyles, useTheme } from '@rn-vui/themed';
import type React from 'react';
import { useEffect } from 'react';
import { TouchableOpacity } from 'react-native';

type NfcHeaderButtonProps = {
  visible: boolean;
  onPress: () => void;
};

export const NfcHeaderButton: React.FC<NfcHeaderButtonProps> = ({ visible, onPress }) => {
  const {
    theme: { colors },
  } = useTheme();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const styles = useStyles();

  useEffect(() => {
    if (!visible) {
      navigation.setOptions(noHeaderRight);
      return;
    }

    navigation.setOptions(
      headerRightNoGlass(() => (
        <TouchableOpacity
          {...testProps('nfc-icon')}
          style={styles.nfcIcon}
          accessibilityLabel="NFC"
          accessibilityRole="button"
          onPress={onPress}
        >
          <CustomIcon name="nfc" color={colors.textOnBackground} size={24} />
        </TouchableOpacity>
      )),
    );
  }, [visible, onPress, navigation, colors.textOnBackground, styles.nfcIcon]);

  return null;
};

const useStyles = makeStyles(() => ({
  nfcIcon: {
    marginRight: 10,
    padding: 12,
    alignItems: 'center',
    justifyContent: 'center',
    aspectRatio: 1,
  },
}));
