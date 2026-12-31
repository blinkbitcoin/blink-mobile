import LogoDarkMode from '@app/assets/logo/app-logo-dark.svg';
import LogoLightMode from '@app/assets/logo/blink-logo-light.svg';
import { BlinkIcon } from '@app/components/atomic/blink-icon';
import { BlinkPrimaryButton } from '@app/components/atomic/blink-primary-button';
import { BlinkSecondaryButton } from '@app/components/atomic/blink-secondary-button';
import { CloseHeader } from '@app/components/close-header';
import { Screen } from '@app/components/screen';
import { SuccessActionComponent } from '@app/components/success-action';
import { SuccessActionTag } from '@app/components/success-action/success-action';
import { CompletedTextAnimation, SuccessIconAnimation } from '@app/components/success-animation';
import { getDevScenario } from '@app/config/dev-scenario';
import { useRemoteConfig } from '@app/config/feature-flags-context';
import { useSettingsScreenQuery } from '@app/graphql/generated';
import { useClipboard, useScreenshot } from '@app/hooks';
import { useI18nContext } from '@app/i18n/i18n-react';
import type { TranslationFunctions } from '@app/i18n/i18n-types';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import { radius } from '@app/rne-theme/radius';
import { staticSurface } from '@app/rne-theme/surfaces';
import { formatUnixTimestampYMDHM } from '@app/utils/date';
import { PaymentType } from '@blinkbitcoin/blink-client';
import { type RouteProp, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Divider, makeStyles, Text, useTheme } from '@rn-vui/themed';
import { type LNURLPaySuccessAction, utils } from 'lnurl-pay';
import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, ScrollView, View } from 'react-native';
import ViewShot, { type ViewShotRef } from 'react-native-view-shot';
import { testProps } from '../../utils/testProps';
import { formatTimeToMempool, timeToMempool } from '../transaction-detail-screen/format-time';
import type { PaymentDetailType } from './payment-details/index.types';
import { receiptDestination } from './receipt-destination';
import type { PaymentSendCompletedStatus } from './use-send-payment';

/** The logo's artwork inside both logo files, so it draws at Figma's 176 x 53.4
 *  without the files' own padding. */
const LOGO_ARTWORK_VIEW_BOX = '112.4 93.73 769 233.44';

/** The shared image's margin above the logo and below the card, equal so the image is
 *  framed evenly however tall the card grows. On screen it is also Figma's 30 between
 *  the card and Share. */
const SHARE_IMAGE_MARGIN = 30;

type StatusProcessed = 'SUCCESS' | 'QUEUED';

interface Props {
  route: RouteProp<RootStackParamList, 'sendBitcoinCompleted'>;
}

/** Only a send queued for the mempool arrives here pending: any other pending send goes
 *  to the pending screen instead (blink-wip#2127). */
const processStatus = (status: PaymentSendCompletedStatus): StatusProcessed =>
  status === 'SUCCESS' ? 'SUCCESS' : 'QUEUED';

const formatPaymentType = ({
  blinkToBlinkLabel,
  paymentType,
}: {
  blinkToBlinkLabel: string;
  paymentType?: PaymentType | string;
}): string => {
  return paymentType === PaymentType.Intraledger ? blinkToBlinkLabel : (paymentType ?? '');
};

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

const PaymentDetailsSection: React.FC<{
  currencyAmount?: string;
  satAmount?: string;
  satFeeAmount?: string;
  currencyFeeAmount?: string;
  usernameTitle: string;
  destination?: string;
  createdAt?: number;
  paymentType?: PaymentDetailType;
  noteMessage: string;
  LL: TranslationFunctions;
}> = ({
  currencyAmount,
  satAmount,
  satFeeAmount,
  currencyFeeAmount,
  usernameTitle,
  destination,
  createdAt,
  paymentType,
  noteMessage,
  LL,
}) => {
  const styles = useStyles();
  const {
    theme: { colors },
  } = useTheme();
  const { copyToClipboard } = useClipboard();

  const formattedTime = createdAt ? formatUnixTimestampYMDHM({ timestampSeconds: createdAt }) : '';

  /** Sats lead only when there is no display amount to lead with. With no fiat price the
   *  display currency is sats too, so a second line that repeats the first is dropped. */
  const amountTitle = currencyAmount || satAmount;
  const amountSubtitle = currencyAmount && satAmount !== currencyAmount ? satAmount : undefined;
  const feeText = currencyFeeAmount || satFeeAmount;
  const feeSubValue =
    currencyFeeAmount && satFeeAmount !== currencyFeeAmount ? satFeeAmount : undefined;

  /** Tapping Recipient copies it in full, with no hint on the row. */
  const copyRecipient = destination
    ? () =>
        copyToClipboard({
          content: destination,
          message: LL.SendBitcoinConfirmationScreen.copiedDestination(),
        })
    : undefined;

  return (
    <View style={styles.receiptCard}>
      {amountTitle ? (
        <>
          <View style={styles.amountHeader} {...testProps('Receipt Amount')}>
            <Text type="h1" bold style={styles.amountText}>
              {amountTitle}
            </Text>
            {amountSubtitle ? (
              <Text type="p3" style={styles.amountText}>
                {amountSubtitle}
              </Text>
            ) : null}
          </View>
          <Divider color={colors.neutral} width={1} style={styles.divider} />
        </>
      ) : null}

      <SuccessActionComponent
        title={LL.SendBitcoinScreen.feeLabel()}
        text={feeText}
        subValue={feeSubValue}
        inlineSubValue
        titleStyle={styles.rowTitle}
        key="fee"
        visible={Boolean(feeText)}
      />
      <SuccessActionComponent
        title={LL.SendBitcoinScreen.sender()}
        text={usernameTitle}
        titleStyle={styles.rowTitle}
        key="sender"
        visible={Boolean(usernameTitle)}
      />
      <SuccessActionComponent
        title={LL.SendBitcoinScreen.recipient()}
        text={
          destination && paymentType ? receiptDestination(paymentType, destination) : destination
        }
        titleStyle={styles.rowTitle}
        onPress={copyRecipient}
        key="recipient"
        visible={Boolean(destination)}
      />
      <SuccessActionComponent
        title={LL.SendBitcoinScreen.time()}
        text={formattedTime}
        titleStyle={styles.rowTitle}
        key="time"
        visible={Boolean(createdAt)}
      />
      <SuccessActionComponent
        title={LL.SendBitcoinScreen.type()}
        text={formatPaymentType({
          blinkToBlinkLabel: LL.common.blinkToBlink(),
          paymentType,
        })}
        titleStyle={styles.rowTitle}
        key="type"
        visible={Boolean(paymentType)}
      />
      <SuccessActionComponent
        title={LL.SendBitcoinScreen.noteLabel()}
        text={noteMessage}
        titleStyle={styles.rowTitle}
        key="note"
        visible={Boolean(noteMessage)}
      />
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
  const {
    theme: { mode },
  } = useTheme();
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList, 'sendBitcoinCompleted'>>();
  const { LL } = useI18nContext();

  const { data } = useSettingsScreenQuery({ fetchPolicy: 'cache-first' });
  const { successIconDuration } = useRemoteConfig();

  const status = processStatus(statusRaw);
  const usernameTitle = data?.me?.username || LL.common.blinkUser();
  const successActionMessage = useSuccessMessage(successAction, preimage);
  /** The Note shows the LNURL success action if present, otherwise the payment memo. */
  const devNote =
    __DEV__ && getDevScenario() === 'send:outcome:success-note' ? 'Thanks, order 42' : '';
  const noteMessage = successActionMessage || note?.trim() || devNote;
  const Logo = mode === 'dark' ? LogoDarkMode : LogoLightMode;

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
        <ViewShot ref={viewRef} style={styles.viewShot}>
          <View style={styles.logoWrap}>
            <Logo width={176} height={53.4} viewBox={LOGO_ARTWORK_VIEW_BOX} />
          </View>
          <PaymentDetailsSection
            currencyAmount={currencyAmount}
            satAmount={satAmount}
            satFeeAmount={satFeeAmount}
            currencyFeeAmount={currencyFeeAmount}
            usernameTitle={usernameTitle}
            destination={destination}
            createdAt={createdAt}
            paymentType={paymentType}
            noteMessage={noteMessage}
            LL={LL}
          />
        </ViewShot>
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

const useStyles = makeStyles(({ colors }) => ({
  viewShot: {
    backgroundColor: colors.backgroundDefault,
    paddingHorizontal: 20,
    paddingBottom: SHARE_IMAGE_MARGIN,
  },
  completedText: {
    textAlign: 'center',
    marginTop: 20,
    marginHorizontal: 28,
  },
  logoWrap: {
    alignItems: 'center',
    paddingTop: SHARE_IMAGE_MARGIN,
    paddingBottom: 40,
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
  receiptCard: {
    gap: 14,
    ...staticSurface(colors),
    borderRadius: radius.default,
    paddingTop: 14,
    paddingHorizontal: 20,
    paddingBottom: 20,
  },
  amountHeader: {
    gap: 5,
    paddingBottom: 5,
  },
  amountText: {
    color: colors.textOnBackground,
    textAlign: 'center',
  },
  divider: {
    marginTop: -0.5,
    marginBottom: 9.5,
  },
  rowTitle: {
    color: colors.textSecondary,
    width: 100,
    marginRight: 5,
  },
  successViewContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
}));

export default SendBitcoinCompletedScreen;
