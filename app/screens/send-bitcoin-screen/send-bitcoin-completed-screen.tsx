import { BlinkIcon } from '@app/components/atomic/blink-icon';
import { BlinkPrimaryButton } from '@app/components/atomic/blink-primary-button';
import { BlinkSecondaryButton } from '@app/components/atomic/blink-secondary-button';
import { CloseHeader } from '@app/components/close-header';
import { Screen } from '@app/components/screen';
import { SuccessActionTag } from '@app/components/success-action/success-action';
import { CompletedTextAnimation, SuccessIconAnimation } from '@app/components/success-animation';
import { getDevScenario } from '@app/config/dev-scenario';
import { useRemoteConfig } from '@app/config/feature-flags-context';
import { useScreenshot } from '@app/hooks';
import { useI18nContext } from '@app/i18n/i18n-react';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import { type RouteProp, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { makeStyles, Text } from '@rn-vui/themed';
import { type LNURLPaySuccessAction, utils } from 'lnurl-pay';
import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, ScrollView, View } from 'react-native';
import type { ViewShotRef } from 'react-native-view-shot';
import { testProps } from '../../utils/testProps';
import { formatTimeToMempool, timeToMempool } from '../transaction-detail-screen/format-time';
import { Receipt } from './receipt';
import type { PaymentSendCompletedStatus } from './use-send-payment';

type StatusProcessed = 'SUCCESS' | 'QUEUED';

interface Props {
  route: RouteProp<RootStackParamList, 'sendBitcoinCompleted'>;
}

/** Only a send queued for the mempool arrives here pending: any other pending send goes
 *  to the pending screen instead (blink-wip#2127). */
const processStatus = (status: PaymentSendCompletedStatus): StatusProcessed =>
  status === 'SUCCESS' ? 'SUCCESS' : 'QUEUED';

const useSuccessMessage = (successAction?: LNURLPaySuccessAction, preimage?: string): string => {
  return useCallback(() => {
    if (!successAction) return '';

    const { tag, message, description, url } = successAction;
    const decryptedMessage =
      tag === SuccessActionTag.AES && preimage
        ? utils.decipherAES({ successAction, preimage })
        : null;

    const textContent = [message, description, decryptedMessage].filter(Boolean).join(' ');
    const includeUrl = url && !textContent.includes(url);

    return includeUrl ? `${textContent} ${url}`.trim() : textContent;
  }, [successAction, preimage])();
};

const STALE_BACKGROUND_MS = 30_000;

/** Quick trips away (opening a link, locking the phone) keep the receipt on return. */
const useOnStaleBackgroundReturn = (onStaleReturn: () => void) => {
  const backgroundedAt = useRef<number | null>(null);
  const onStaleReturnRef = useRef(onStaleReturn);

  useEffect(() => {
    onStaleReturnRef.current = onStaleReturn;
  }, [onStaleReturn]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextAppState) => {
      if (nextAppState === 'background') {
        backgroundedAt.current = Date.now();
        return;
      }
      const tripStartedAt = backgroundedAt.current;
      const isReturningToForeground = nextAppState === 'active' && tripStartedAt !== null;
      if (!isReturningToForeground) return;

      backgroundedAt.current = null;
      const isStale = Date.now() - tripStartedAt >= STALE_BACKGROUND_MS;
      if (isStale) {
        onStaleReturnRef.current();
      }
    });
    return () => subscription.remove();
  }, []);
};

const SuccessIconComponent: React.FC<{
  status: StatusProcessed;
  arrivalAtMempoolEstimate: number | undefined;
}> = ({ status, arrivalAtMempoolEstimate }) => {
  const styles = useStyles();
  const { LL, locale } = useI18nContext();

  const getStatusIcon = () => {
    switch (status) {
      case 'SUCCESS':
        return <BlinkIcon accessible={false} name="payment-success" size={100} />;
      case 'QUEUED':
        return <BlinkIcon accessible={false} name="payment-pending" size={100} />;
    }
  };

  const getStatusText = () => {
    switch (status) {
      case 'SUCCESS':
        return LL.SendBitcoinScreen.success();
      case 'QUEUED':
        return LL.TransactionDetailScreen.txNotBroadcast({
          countdown: formatTimeToMempool(
            timeToMempool(arrivalAtMempoolEstimate as number),
            LL,
            locale,
          ),
        });
    }
  };

  return (
    <View style={styles.successViewContainer} {...testProps('Success Text')}>
      <SuccessIconAnimation>{getStatusIcon()}</SuccessIconAnimation>
      <CompletedTextAnimation>
        <Text style={styles.completedText} {...testProps(status)} type={'p2'}>
          {getStatusText()}
        </Text>
      </CompletedTextAnimation>
    </View>
  );
};

const SendBitcoinCompletedScreen: React.FC<Props> = ({ route }) => {
  const [showSuccessIcon, setShowSuccessIcon] = useState(!route.params.hasShownSuccess);
  const viewRef = useRef<ViewShotRef>(null);

  const {
    arrivalAtMempoolEstimate,
    status: statusRaw,
    successAction,
    preimage,
    note,
    currencyAmount,
    satAmount,
    currencyFeeAmount,
    satFeeAmount,
    destination,
    paymentType,
    createdAt,
  } = route.params;

  const styles = useStyles();
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList, 'sendBitcoinCompleted'>>();
  const { LL } = useI18nContext();

  const { successIconDuration } = useRemoteConfig();

  const status = processStatus(statusRaw);
  const successActionMessage = useSuccessMessage(successAction, preimage);
  /** Message shows the LNURL success action if present, otherwise the payment memo. */
  const devNote =
    __DEV__ && getDevScenario() === 'send:outcome:success-note' ? 'Thanks, order 42' : '';
  const message = successActionMessage || note?.trim() || devNote;

  const { captureAndShare } = useScreenshot(viewRef);

  useEffect(() => {
    if (!showSuccessIcon) return;
    const timer = setTimeout(() => setShowSuccessIcon(false), successIconDuration);
    return () => clearTimeout(timer);
  }, [showSuccessIcon, successIconDuration]);

  const handleNavigateHome = useCallback(() => navigation.popToTop(), [navigation]);

  /** Carries a stale return that arrived while the receipt was covered, until the focus
   *  listener below can spend it. Dropping it instead would strand the receipt for the rest
   *  of the session, which is the very thing this screen dismisses itself to avoid. */
  const isDismissalDeferred = useRef(false);

  /** A covered receipt must not steal navigation: on a second background trip taken from
   *  the app-lock screen, popping would tear the lock off the stack and expose Home while
   *  the app is still locked. The first trip is never covered, because AppStateWrapper
   *  raises the lock only after awaiting the keystore, so this synchronous listener always
   *  runs first. That relock has to stay asynchronous: were it to push the lock before this
   *  runs, the receipt would survive underneath and the isResume goBack would land the user
   *  right back on it. */
  const handleStaleReturn = useCallback(() => {
    if (!navigation.isFocused()) {
      isDismissalDeferred.current = true;
      return;
    }
    handleNavigateHome();
  }, [navigation, handleNavigateHome]);

  useOnStaleBackgroundReturn(handleStaleReturn);

  /** Whatever covered the receipt is gone and the stale one is on screen again, so the
   *  dismissal held back above is safe to run now. */
  useEffect(
    () =>
      navigation.addListener('focus', () => {
        if (!isDismissalDeferred.current) return;
        isDismissalDeferred.current = false;
        handleNavigateHome();
      }),
    [navigation, handleNavigateHome],
  );

  if (showSuccessIcon) {
    return (
      <Screen headerShown={false}>
        <SuccessIconComponent status={status} arrivalAtMempoolEstimate={arrivalAtMempoolEstimate} />
      </Screen>
    );
  }

  return (
    <Screen headerShown={false}>
      <CloseHeader testID="close" onClose={handleNavigateHome} />

      {/* The shared image is the logo and the card only, captured in place: nothing on
          screen hides or moves for it, and a receipt taller than the screen is shared
          whole. */}
      <ScrollView style={styles.container} contentContainerStyle={styles.scrollContent}>
        <Receipt
          ref={viewRef}
          currencyAmount={currencyAmount}
          satAmount={satAmount}
          currencyFeeAmount={currencyFeeAmount}
          satFeeAmount={satFeeAmount}
          counterParty={destination}
          createdAt={createdAt}
          paymentType={paymentType}
          message={message}
        />
      </ScrollView>

      <View style={styles.actions}>
        <BlinkPrimaryButton
          onPress={captureAndShare}
          title={LL.common.share()}
          underlayColor="transparent"
        />
        <BlinkSecondaryButton title={LL.common.close()} onPress={handleNavigateHome} />
      </View>
    </Screen>
  );
};

const useStyles = makeStyles(() => ({
  completedText: {
    textAlign: 'center',
    marginTop: 20,
    marginHorizontal: 28,
  },
  container: {
    flex: 1,
  },
  /** Figma's logo sits 30 under a 60-high header; the shared close row is 44, so the
   *  other 16 go above the shared image rather than into it. */
  scrollContent: {
    paddingTop: 16,
  },
  actions: {
    gap: 10,
    marginHorizontal: 20,
    marginBottom: 20,
  },
  successViewContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
}));

export default SendBitcoinCompletedScreen;
