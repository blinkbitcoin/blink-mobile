import { BlinkIcon } from '@app/components/atomic/blink-icon';
import { useI18nContext } from '@app/i18n/i18n-react';
import { fonts } from '@app/rne-theme/fonts';

import { radius } from '@app/rne-theme/radius';
import { makeStyles, Text, useTheme } from '@rn-vui/themed';
import { TouchableOpacity, View } from 'react-native';
import Modal from 'react-native-modal';

const wallets = [
  'Blink Wallet',
  'Blue Wallet',
  'Breez',
  'Phoenix',
  'Simple Bitcoin Wallet (SBW)',
  'Wallet of Satoshi',
];

const useStyles = makeStyles(({ colors }) => ({
  modalView: {
    backgroundColor: colors.backgroundDefault,
    maxFlex: 1,
    maxHeight: '75%',
    borderRadius: radius.popup,
    padding: 20,
  },
  titleContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  walletsContainer: {
    paddingLeft: 10,
  },
  bodyText: {
    fontSize: 18,
    fontFamily: fonts.regular,
  },
}));

type SetAddressModalProps = {
  modalVisible: boolean;
  toggleModal?: () => void;
};

export const AddressExplainerModal = ({ modalVisible, toggleModal }: SetAddressModalProps) => {
  const {
    theme: { colors },
  } = useTheme();
  const styles = useStyles();

  const { LL } = useI18nContext();

  return (
    <Modal
      isVisible={modalVisible}
      backdropOpacity={0.3}
      backdropColor={colors.textDisabled}
      onBackdropPress={toggleModal}
      swipeDirection={modalVisible ? ['down'] : ['up']}
    >
      <View style={styles.modalView}>
        <View style={styles.titleContainer}>
          <Text type="h1" bold>
            {LL.BlinkAddressScreen.howToUseYourAddress()}
          </Text>
          <TouchableOpacity onPress={toggleModal} accessibilityLabel={LL.common.close()}>
            <BlinkIcon name="close" size={32} color={colors.textOnBackground} />
          </TouchableOpacity>
        </View>
        <Text style={styles.bodyText}>{LL.BlinkAddressScreen.howToUseYourAddressExplainer()}</Text>
        <Text style={styles.walletsContainer}>
          {wallets.map((wallet) => (
            <Text key={wallet} style={styles.bodyText}>
              {'\n'}
              {'\u2022 '}
              {wallet}
            </Text>
          ))}
        </Text>
      </View>
    </Modal>
  );
};
