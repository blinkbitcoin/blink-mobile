import { BlinkErrorBox } from '@app/components/atomic/blink-error-box';
import { BlinkTertiaryButton } from '@app/components/atomic/blink-tertiary-button';
import { TrialAccountLimitsModal } from '@app/components/upgrade-account-modal';
import type { AccountLevel } from '@app/graphql/level-context';
import { useDisplayCurrency } from '@app/hooks/use-display-currency';
import { useI18nContext } from '@app/i18n/i18n-react';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { makeStyles, Text } from '@rn-vui/themed';
import { useCallback, useRef, useState } from 'react';

import { AmountInvalidReason, type AmountStatus } from './payment-details';

export type SendBitcoinDetailsExtraInfoProps = {
  errorMessage?: string;
  amountStatus: AmountStatus;
  currentLevel: AccountLevel;
};

export const SendBitcoinDetailsExtraInfo = ({
  errorMessage,
  amountStatus,
  currentLevel,
}: SendBitcoinDetailsExtraInfoProps) => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const [isUpgradeAccountModalVisible, setIsUpgradeAccountModalVisible] = useState(false);
  const closeModal = () => setIsUpgradeAccountModalVisible(false);
  const openModal = () => setIsUpgradeAccountModalVisible(true);

  const reopenUpgradeModal = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (reopenUpgradeModal.current) {
        openModal();
        reopenUpgradeModal.current = false;
      }
    }, []),
  );

  const { LL } = useI18nContext();
  const { formatMoneyAmount } = useDisplayCurrency();
  const styles = useStyles();

  if (errorMessage) {
    return <BlinkErrorBox errorMessage={errorMessage} filled={false} announce />;
  }

  if (amountStatus.validAmount) {
    return null;
  }

  switch (amountStatus.invalidReason) {
    case AmountInvalidReason.InsufficientLimit:
      return (
        <>
          <BlinkErrorBox
            filled={false}
            announce
            errorMessage={LL.SendBitcoinScreen.amountExceedsLimit({
              limit: formatMoneyAmount({
                moneyAmount: amountStatus.remainingLimit,
              }),
            })}
          />
          <TrialAccountLimitsModal
            closeModal={closeModal}
            isVisible={isUpgradeAccountModalVisible}
            beforeSubmit={() => {
              reopenUpgradeModal.current = true;
            }}
          />
          {currentLevel === 'ZERO' ? (
            <Text type="p2" style={styles.upgradeAccountText} onPress={openModal}>
              {LL.SendBitcoinScreen.upgradeAccountToIncreaseLimit()}
            </Text>
          ) : null}
          {currentLevel === 'ONE' ? (
            <BlinkTertiaryButton
              clear
              containerStyle={styles.increaseLimitsButton}
              hitSlop={12}
              title={LL.TransactionLimitsScreen.increaseLimits()}
              onPress={() => navigation.navigate('fullOnboardingFlow')}
            />
          ) : null}
        </>
      );
    case AmountInvalidReason.InsufficientBalance:
      return (
        <BlinkErrorBox
          filled={false}
          announce
          errorMessage={LL.SendBitcoinScreen.amountExceed({
            balance: formatMoneyAmount({ moneyAmount: amountStatus.balance }),
          })}
        />
      );
    default:
      return null;
  }
};

const useStyles = makeStyles(() => {
  return {
    upgradeAccountText: {
      marginTop: 5,
      marginBottom: 10,
      textAlign: 'center',
      textDecorationLine: 'underline',
    },
    increaseLimitsButton: {
      alignSelf: 'center',
      marginTop: 5,
      marginBottom: 10,
    },
  };
});
