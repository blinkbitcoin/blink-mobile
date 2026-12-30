import { BlinkIcon } from '@app/components/atomic/blink-icon';
import CustomModal from '@app/components/custom-modal/custom-modal';
import { useAppConfig } from '@app/hooks';
import { useI18nContext } from '@app/i18n/i18n-react';
import { radius } from '@app/rne-theme/radius';
import { labelledTestProps } from '@app/utils/testProps';
import { CheckBox, makeStyles, Text, useTheme } from '@rn-vui/themed';
import type React from 'react';
import { type Dispatch, useCallback, useState } from 'react';
import { TouchableOpacity, View } from 'react-native';
import {
  DestinationState,
  SendBitcoinActions,
  type SendBitcoinDestinationAction,
  type SendBitcoinDestinationState,
} from './send-bitcoin-reducer';

export type ConfirmDestinationModalProps = {
  destinationState: SendBitcoinDestinationState;
  dispatchDestinationStateAction: Dispatch<SendBitcoinDestinationAction>;
};

export const ConfirmDestinationModal: React.FC<ConfirmDestinationModalProps> = ({
  destinationState,
  dispatchDestinationStateAction,
}) => {
  const styles = useStyles();
  const {
    theme: { colors },
  } = useTheme();
  const { LL } = useI18nContext();
  const { appConfig } = useAppConfig();
  const { lnAddressHostname: lnDomain, name: bankName } = appConfig.blinkInstance;
  const [confirmationEnabled, setConfirmationEnabled] = useState(false);
  const confirmDestination = useCallback(() => {
    dispatchDestinationStateAction({
      type: SendBitcoinActions.SetConfirmed,
      payload: { unparsedDestination: destinationState.unparsedDestination },
    });
  }, [destinationState, dispatchDestinationStateAction]);

  if (destinationState.destinationState !== DestinationState.RequiresUsernameConfirmation)
    return null;

  const lnAddress = `${destinationState?.confirmationUsernameType?.username}@${lnDomain}`;

  const goBack = () => {
    dispatchDestinationStateAction({
      type: SendBitcoinActions.SetUnparsedDestination,
      payload: { unparsedDestination: destinationState.unparsedDestination },
    });
  };

  return (
    <CustomModal
      isVisible={
        destinationState.destinationState === DestinationState.RequiresUsernameConfirmation
      }
      toggleModal={goBack}
      title={LL.SendBitcoinDestinationScreen.confirmUsernameModal.title()}
      image={<BlinkIcon accessible={false} name="info" size={100} color={colors.accent} />}
      body={
        <View style={styles.body}>
          <Text type={'p2'} color={colors.warning} style={styles.warningText}>
            {LL.SendBitcoinDestinationScreen.confirmUsernameModal.warning({
              bankName,
            })}
          </Text>
        </View>
      }
      nonScrollingContent={
        <TouchableOpacity
          style={styles.checkBoxTouchable}
          onPress={() => setConfirmationEnabled(!confirmationEnabled)}
        >
          <View style={styles.checkBoxContainer}>
            <CheckBox
              {...labelledTestProps(
                LL.SendBitcoinDestinationScreen.confirmUsernameModal.checkBox({
                  lnAddress,
                }),
              )}
              containerStyle={styles.checkBox}
              checked={confirmationEnabled}
              iconType="ionicon"
              checkedIcon={'checkbox'}
              uncheckedIcon={'square-outline'}
              onPress={() => setConfirmationEnabled(!confirmationEnabled)}
            />
            <Text testID="address-is-right" type={'p2'} style={styles.checkBoxText}>
              {LL.SendBitcoinDestinationScreen.confirmUsernameModal.checkBox({
                lnAddress,
              })}
            </Text>
          </View>
        </TouchableOpacity>
      }
      primaryButtonOnPress={confirmDestination}
      primaryButtonDisabled={!confirmationEnabled}
      primaryButtonTitle={LL.SendBitcoinDestinationScreen.confirmUsernameModal.confirmButton()}
      secondaryButtonTitle={LL.common.back()}
      secondaryButtonOnPress={goBack}
    />
  );
};

const useStyles = makeStyles(({ colors }) => ({
  modalCard: {
    backgroundColor: colors.backgroundDefault,
    borderRadius: radius.popup,
    padding: 18,
  },
  warningText: {
    textAlign: 'center',
  },
  body: {
    rowGap: 12,
  },
  buttonContainer: {
    rowGap: 12,
  },
  titleContainer: {
    marginBottom: 12,
  },
  checkBox: {
    paddingLeft: 0,
    backgroundColor: 'transparent',
  },
  checkBoxTouchable: {
    marginTop: 12,
  },
  checkBoxContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.surfaceInteractive,
    borderRadius: radius.default,
  },
  checkBoxText: {
    flex: 1,
  },
}));
