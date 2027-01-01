import { BlinkIcon } from '@app/components/atomic/blink-icon';
import { useAccountDefaultWalletLazyQuery, WalletCurrency } from '@app/graphql/generated';
import { usePriceConversion } from '@app/hooks';
import { useScanContext } from '@app/hooks/use-scan-context';
import { useI18nContext } from '@app/i18n/i18n-react';
import { parseDestination } from '@app/screens/send-bitcoin-screen/payment-destination';
import {
  DestinationDirection,
  type ReceiveDestination,
} from '@app/screens/send-bitcoin-screen/payment-destination/index.types';
import { toUsdMoneyAmount, type WalletAmount } from '@app/types/amounts';
import { logParseDestinationResult } from '@app/utils/analytics';
import { isIOS } from '@rn-vui/base';
import { makeStyles, Text, useTheme } from '@rn-vui/themed';
import * as React from 'react';
import { Alert, Pressable, View } from 'react-native';
import Modal from 'react-native-modal';
import NfcManager, { Ndef, type NdefRecord, NfcError, NfcTech } from 'react-native-nfc-manager';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BlinkSecondaryButton } from '../atomic/blink-secondary-button';

export const ModalNfc: React.FC<{
  isActive: boolean;
  setIsActive: (arg: boolean) => void;
  settlementAmount?: WalletAmount<WalletCurrency>;
  receiveViaNFC: (destination: ReceiveDestination) => Promise<void>;
}> = ({ isActive, setIsActive, settlementAmount, receiveViaNFC }) => {
  const scanContext = useScanContext();
  const { bitcoinNetwork } = scanContext;
  const hasWallets = scanContext.myWalletIds.length > 0;

  /** The wallets are a new list on every balance refresh of a self-custodial wallet, which
   *  must not start a second read while the reader waits for a card. */
  const scanContextRef = React.useRef(scanContext);
  React.useLayoutEffect(() => {
    scanContextRef.current = scanContext;
  });

  const [accountDefaultWalletQuery] = useAccountDefaultWalletLazyQuery({
    fetchPolicy: 'no-cache',
  });

  const styles = useStyles();
  const {
    theme: { colors },
  } = useTheme();

  const { LL } = useI18nContext();

  const dismiss = React.useCallback(() => {
    setIsActive(false);
    NfcManager.cancelTechnologyRequest();
  }, [setIsActive]);

  const { convertMoneyAmount } = usePriceConversion();

  React.useEffect(() => {
    if (isActive && !settlementAmount) {
      Alert.alert(LL.ReceiveScreen.enterAmountFirst());
      setIsActive(false);
      return;
    }

    if (!convertMoneyAmount) return;

    if (
      isActive &&
      settlementAmount &&
      convertMoneyAmount &&
      convertMoneyAmount(toUsdMoneyAmount(settlementAmount?.amount), WalletCurrency.Btc).amount ===
        0
    ) {
      Alert.alert(LL.ReceiveScreen.cantReceiveZeroSats());
      setIsActive(false);
      return;
    }

    if (!LL || !hasWallets || !bitcoinNetwork || !isActive || !receiveViaNFC || !settlementAmount) {
      return;
    }

    const init = async () => {
      let result: NdefRecord | undefined;
      let lnurl: string;

      try {
        const isSupported = await NfcManager.isSupported();

        // TODO: menu should only appear if this is a supported feature?
        if (!isSupported) {
          Alert.alert(LL.SettingsScreen.nfcNotSupported());
          dismiss();
          return;
        }

        // v4 asks for start() to settle before a technology request.
        await NfcManager.start();

        await NfcManager.requestTechnology(NfcTech.Ndef);

        const tag = await NfcManager.getTag();

        result = tag?.ndefMessage?.find((record) => {
          const payload = record.payload;
          const payloadString = Ndef.text.decodePayload(new Uint8Array(payload));

          if (payloadString.toLowerCase().includes('lnurl')) {
            return record;
          }

          return false;
        });

        if (!result) {
          Alert.alert(LL.SettingsScreen.nfcNotCompatible());
          dismiss();
          return;
        }

        lnurl = Ndef.text.decodePayload(new Uint8Array(result.payload));
      } catch (error) {
        // The user closed the sheet: there is no failure to tell them of.
        if (error instanceof NfcError.UserCancel) {
          dismiss();
          return;
        }

        Alert.alert(LL.SettingsScreen.nfcError());
        // biome-ignore lint/suspicious/noConsole: deliberate error report for a failed NFC read
        console.error({ error }, `can't fetch the Ndef payload`);
        dismiss();
        return;
      }

      // TODO: add a loading icon because this call do a fetch() to an external server
      // and the response can be arbitrary long

      const destination = await parseDestination({
        rawInput: lnurl,
        myWalletIds: scanContextRef.current.myWalletIds,
        bitcoinNetwork,
        lnurlDomains: scanContextRef.current.lnurlDomains,
        accountDefaultWalletQuery,
      });
      logParseDestinationResult(destination);

      if (destination.valid && settlementAmount && convertMoneyAmount) {
        if (destination.destinationDirection === DestinationDirection.Send) {
          Alert.alert(LL.SettingsScreen.nfcOnlyReceive());
        } else {
          let amount = settlementAmount.amount;
          if (settlementAmount.currency === WalletCurrency.Usd) {
            amount = convertMoneyAmount(
              toUsdMoneyAmount(settlementAmount.amount),
              WalletCurrency.Btc,
            ).amount;
          }

          destination.validDestination.minWithdrawable = amount * 1000; // coz msats
          destination.validDestination.maxWithdrawable = amount * 1000; // coz msats

          receiveViaNFC(destination);
        }
      }

      dismiss();
    };

    init();
    // Necessary because receiveViaNFC gets rerendered at useReceiveBitcoin
    // And rerendering that shouldn't cause this useEffect to retrigger
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    LL,
    hasWallets,
    bitcoinNetwork,
    accountDefaultWalletQuery,
    isActive,
    dismiss,
    settlementAmount,
    setIsActive,
    convertMoneyAmount,
  ]);

  return (
    <Modal
      swipeDirection={['down']}
      isVisible={isActive && !isIOS}
      onSwipeComplete={dismiss}
      onBackdropPress={dismiss}
      backdropOpacity={0.3}
      backdropColor={colors.textDisabled}
      swipeThreshold={50}
      propagateSwipe
      style={styles.modal}
    >
      <Pressable
        style={styles.flex}
        onPress={dismiss}
        accessibilityLabel={LL.common.close()}
      ></Pressable>
      <SafeAreaView style={styles.modalForeground}>
        <View style={styles.iconContainer}>
          <BlinkIcon
            accessible={false}
            name="minus"
            size={72}
            color={colors.textDisabled}
            style={styles.icon}
          />
        </View>
        <Text type="h1" bold style={styles.message}>
          {LL.SettingsScreen.nfcScanNow()}
        </Text>
        <View style={styles.scanIconContainer}>
          <BlinkIcon accessible={false} name="scan" size={140} color={colors.textSecondary} />
        </View>
        <View style={styles.buttonContainer}>
          <BlinkSecondaryButton title={LL.common.cancel()} onPress={dismiss} />
        </View>
      </SafeAreaView>
    </Modal>
  );
};

const useStyles = makeStyles(({ colors }) => ({
  flex: {
    maxHeight: '25%',
    flex: 1,
  },

  buttonContainer: {
    marginBottom: 32,
  },

  icon: {
    height: 40,
    top: -40,
  },

  iconContainer: {
    height: 14,
  },

  scanIconContainer: {
    height: 40,
    flex: 1,
  },

  message: {
    marginVertical: 8,
  },

  modal: {
    margin: 0,
    flex: 3,
  },

  modalForeground: {
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 10,
    flex: 1,
    backgroundColor: colors.backgroundDefault,
  },

  modalContent: {
    backgroundColor: 'white',
  },
}));
