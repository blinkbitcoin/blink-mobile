import { BlinkIcon } from '@app/components/atomic/blink-icon';
import { BlinkPrimaryButton } from '@app/components/atomic/blink-primary-button';
import { BlinkSecondaryButton } from '@app/components/atomic/blink-secondary-button';
import { Screen } from '@app/components/screen';
import { ScreenSecurityGate } from '@app/components/screen-security-gate';
import { QrCodeComponent } from '@app/components/totp-export';
import { useClipboard } from '@app/hooks';
import { useI18nContext } from '@app/i18n/i18n-react';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import { labelledTestProps, testProps } from '@app/utils/testProps';
import { getCrashlytics, recordError } from '@react-native-firebase/crashlytics';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { makeStyles, Text, useTheme } from '@rn-vui/themed';
import * as React from 'react';
import { Alert, Share, TouchableOpacity, View } from 'react-native';

const CLIPBOARD_CLEAR_MS = 60_000;

type Props = {
  secret: string;
  name: string;
};

/** The gate mounts this only once the screenshot guard is actually on — the secret,
 *  its QR and the Copy/Share actions must not exist while registration is pending.
 *  The dismissal guard lives in the wrapper below so it also covers the pending
 *  and failed states. */
const ApiKeySecretRevealContent: React.FC<Props & { onDone: () => void }> = ({
  secret,
  name,
  onDone,
}) => {
  const { LL } = useI18nContext();
  const styles = useStyles();
  const {
    theme: { colors },
  } = useTheme();
  const { copyToClipboard } = useClipboard(CLIPBOARD_CLEAR_MS);

  const copySecret = () =>
    copyToClipboard({ content: secret, message: LL.ApiScreen.secretCopied() });

  const shareSecret = async () => {
    try {
      await Share.share({ message: secret });
    } catch (err) {
      if (err instanceof Error) {
        recordError(getCrashlytics(), err);
        Alert.alert(err.message);
      }
    }
  };

  return (
    <Screen style={styles.container} preset="scroll">
      <View style={styles.header}>
        <BlinkIcon name="check-circle" size={40} color={colors.primary} />
        <Text type="p1" style={styles.name}>
          {name}
        </Text>
        <Text type="p3" color={colors.grey2} style={styles.warning}>
          {LL.ApiScreen.secretWarning()}
        </Text>
      </View>

      <View style={styles.qrContainer}>
        <QrCodeComponent value={secret} />
      </View>

      <TouchableOpacity
        {...testProps('api-key-secret')}
        style={styles.secretContainer}
        onPress={copySecret}
        activeOpacity={0.7}
      >
        <Text type="p2" style={styles.secretText} numberOfLines={1} ellipsizeMode="middle">
          {secret}
        </Text>
        <BlinkIcon name="copy-paste" size={20} color={colors.primary} />
      </TouchableOpacity>

      <BlinkSecondaryButton
        {...labelledTestProps(LL.common.share())}
        title={LL.common.share()}
        iconName="share"
        onPress={shareSecret}
      />

      <View style={styles.buttonsContainer}>
        <BlinkPrimaryButton
          {...labelledTestProps(LL.ApiScreen.done())}
          title={LL.ApiScreen.done()}
          onPress={onDone}
        />
      </View>
    </Screen>
  );
};

export const ApiKeySecretReveal: React.FC<Props> = (props) => {
  const { LL } = useI18nContext();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const allowLeaveRef = React.useRef(false);

  // The dismissal guard is installed here, outside the gate: the one-time secret
  // already sits in the parent's state while registration is pending or failed,
  // so a back swipe must not pop the screen and silently destroy it.
  React.useEffect(() => {
    navigation.setOptions({
      title: LL.ApiScreen.keyCreatedTitle(),
      headerBackVisible: false,
      gestureEnabled: false,
    });
  }, [navigation, LL]);

  // headerBackVisible/gestureEnabled don't cover the Android system back
  // button — block every removal not initiated by Done or a confirmed discard
  React.useEffect(
    () =>
      navigation.addListener('beforeRemove', (e) => {
        if (!allowLeaveRef.current) e.preventDefault();
      }),
    [navigation],
  );

  const finish = React.useCallback(() => {
    allowLeaveRef.current = true;
    navigation.goBack();
  }, [navigation]);

  // The failure view's Back cannot be a plain goBack: it would pop the screen
  // and destroy the unrecoverable secret without a chance to copy it.
  const confirmDiscard = React.useCallback(() => {
    Alert.alert(LL.ApiScreen.discardSecretTitle(), LL.ApiScreen.discardSecretBody(), [
      { text: LL.common.cancel(), style: 'cancel' },
      { text: LL.common.discard(), style: 'destructive', onPress: finish },
    ]);
  }, [LL, finish]);

  return (
    <ScreenSecurityGate onBack={confirmDiscard}>
      <ApiKeySecretRevealContent {...props} onDone={finish} />
    </ScreenSecurityGate>
  );
};

const useStyles = makeStyles(({ colors }) => ({
  container: {
    paddingHorizontal: 20,
    paddingVertical: 20,
    flexGrow: 1,
  },
  header: {
    alignItems: 'center',
    rowGap: 8,
  },
  name: {
    fontWeight: 'bold',
  },
  warning: {
    textAlign: 'center',
  },
  qrContainer: {
    alignItems: 'center',
    marginVertical: 20,
  },
  secretContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: 8,
    gap: 12,
    backgroundColor: colors.grey5,
    marginBottom: 16,
  },
  secretText: {
    flex: 1,
    fontFamily: 'monospace',
    letterSpacing: 0.5,
    color: colors.grey0,
  },
  buttonsContainer: {
    flex: 1,
    justifyContent: 'flex-end',
    marginTop: 20,
    paddingBottom: 20,
  },
}));
