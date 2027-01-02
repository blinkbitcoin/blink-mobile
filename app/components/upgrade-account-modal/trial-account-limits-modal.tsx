import { BlinkIcon } from '@app/components/atomic/blink-icon';
import CustomModal from '@app/components/custom-modal/custom-modal';
import { useLevel1DailyLimit } from '@app/hooks';

import { useI18nContext } from '@app/i18n/i18n-react';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import { PhoneLoginInitiateType } from '@app/screens/phone-auth-screen/phone-login-initiate-type';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { makeStyles, Text, useTheme } from '@rn-vui/themed';
import type * as React from 'react';
import { View } from 'react-native';
import type { LocalizedString } from 'typesafe-i18n';

export type TrialAccountLimitsModalProps = {
  isVisible: boolean;
  closeModal: () => void;
  beforeSubmit?: () => void;
};

const UPGRADE_TO = 1;

export const TrialAccountLimitsModal: React.FC<TrialAccountLimitsModalProps> = ({
  isVisible,
  closeModal,
  beforeSubmit,
}) => {
  const { LL } = useI18nContext();
  const { limit } = useLevel1DailyLimit();
  const styles = useStyles();
  const {
    theme: { colors },
  } = useTheme();

  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList, 'getStarted'>>();

  const navigateToPhoneLogin = () => {
    if (beforeSubmit) beforeSubmit();

    navigation.navigate('login', {
      type: PhoneLoginInitiateType.CreateAccount,
      title: LL.UpgradeAccountModal.upgradeToLevel({ level: UPGRADE_TO }),
      onboarding: true,
    });
    closeModal();
  };

  return (
    <CustomModal
      isVisible={isVisible}
      toggleModal={closeModal}
      image={<BlinkIcon accessible={false} name="upgrade" color={colors.accent} size={100} />}
      title={LL.GetStartedScreen.trialAccountLimits.modalTitle()}
      titleFontSize={21}
      body={
        <View style={styles.modalBody}>
          <LimitItem text={LL.GetStartedScreen.trialAccountLimits.recoveryOption()} />
          <LimitItem text={LL.GetStartedScreen.trialAccountLimits.dailyLimit({ limit })} />
          <LimitItem text={LL.GetStartedScreen.trialAccountLimits.onchainReceive()} />
        </View>
      }
      primaryButtonTitle={LL.UpgradeAccountModal.upgradeToLevel({ level: UPGRADE_TO })}
      primaryButtonOnPress={navigateToPhoneLogin}
      secondaryButtonTitle={LL.common.notNow()}
      secondaryButtonOnPress={closeModal}
    />
  );
};

const LimitItem = ({ text }: { text: LocalizedString }) => {
  const styles = useStyles();

  return (
    <View style={styles.limitRow}>
      <Text type="h2" style={styles.limitText}>
        - {text}
      </Text>
    </View>
  );
};

const useStyles = makeStyles(() => ({
  limitRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  limitText: {
    marginLeft: 12,
  },
  modalBody: {
    marginTop: 5,
    rowGap: 8,
  },
}));
