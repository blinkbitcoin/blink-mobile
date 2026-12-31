import { BlinkIcon, type IconNamesType } from '@app/components/atomic/blink-icon';
import { useAppConfig } from '@app/hooks';
import { useI18nContext } from '@app/i18n/i18n-react';
import { makeStyles, Text, useTheme } from '@rn-vui/themed';
import * as React from 'react';
import { TouchableOpacity, View } from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';
import Modal from 'react-native-modal';
import type { LocalizedString } from 'typesafe-i18n';

type ModalTooltipProps = {
  size?: number;
  type: 'info' | 'advice';
  title?: string;
  text: string;
};

export const ModalTooltip: React.FC<ModalTooltipProps> = ({ size, type, title, text }) => {
  const {
    theme: { colors },
  } = useTheme();

  const { LL } = useI18nContext();
  const {
    appConfig: {
      blinkInstance: { name: bankName },
    },
  } = useAppConfig();
  const [isVisible, setIsVisible] = React.useState(false);
  const toggleModal = () => setIsVisible(!isVisible);
  const styles = useStyles();

  let iconName: IconNamesType;
  let defaultTitle: LocalizedString;
  switch (type) {
    case 'info':
      iconName = 'info';
      defaultTitle = LL.common.bankInfo({ bankName });
      break;
    case 'advice':
      iconName = 'lightbulb';
      defaultTitle = LL.common.bankAdvice({ bankName });
      break;
  }
  const modalTitle = title || defaultTitle;

  return (
    <>
      <TouchableOpacity onPress={toggleModal} accessibilityLabel={modalTitle}>
        <BlinkIcon
          name={iconName}
          size={size ?? 24}
          color={type === 'info' ? colors.textOnBackground : colors.error}
        />
      </TouchableOpacity>
      <Modal
        isVisible={isVisible}
        onBackdropPress={toggleModal}
        coverScreen
        style={styles.modalStyle}
        backdropOpacity={0.3}
        backdropColor={colors.textDisabled}
      >
        <TouchableOpacity
          style={styles.fillerOpacity}
          onPress={toggleModal}
          accessibilityLabel={LL.common.close()}
        />
        <View style={styles.modalCard}>
          <View style={styles.modalTitleContainer}>
            <BlinkIcon accessible={false} name={iconName} size={24} style={styles.iconContainer} />
            <Text type={'h1'}>{modalTitle}</Text>
          </View>
          <ScrollView>
            <Text type={'p1'}>{text}</Text>
          </ScrollView>
        </View>
      </Modal>
    </>
  );
};

const useStyles = makeStyles(({ colors }) => ({
  modalStyle: {
    margin: 0,
    flexDirection: 'column',
    justifyContent: 'flex-end',
  },
  fillerOpacity: {
    flex: 1,
  },
  modalCard: {
    backgroundColor: colors.backgroundDefault,
    maxFlex: 2,
    borderTopLeftRadius: 40,
    borderTopRightRadius: 40,
    padding: 24,
  },
  modalTitleContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },
  iconContainer: {
    color: colors.textOnBackground,
    marginRight: 12,
  },
}));
