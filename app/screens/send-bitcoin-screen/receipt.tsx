import LogoDarkMode from '@app/assets/logo/app-logo-dark.svg';
import LogoLightMode from '@app/assets/logo/blink-logo-light.svg';
import { SuccessActionComponent } from '@app/components/success-action';
import { useClipboard } from '@app/hooks';
import { useOwnUsername } from '@app/hooks/use-own-username';
import { useI18nContext } from '@app/i18n/i18n-react';
import { radius } from '@app/rne-theme/radius';
import { staticSurface } from '@app/rne-theme/surfaces';
import { formatUnixTimestampYMDHM } from '@app/utils/date';
import { testProps } from '@app/utils/testProps';
import { PaymentType } from '@blinkbitcoin/blink-client';
import { Divider, makeStyles, Text, useTheme } from '@rn-vui/themed';
import React from 'react';
import { View } from 'react-native';
import ViewShot, { type ViewShotRef } from 'react-native-view-shot';

import type { PaymentDetailType } from './payment-details/index.types';
import { receiptDestination } from './receipt-destination';

/** The logo's artwork inside both logo files, so it draws at Figma's 176 x 53.4
 *  without the files' own padding. */
const LOGO_ARTWORK_VIEW_BOX = '112.4 93.73 769 233.44';

/** The shared image's margin above the logo and below the card, equal so the image is
 *  framed evenly however tall the card grows. On screen it is also Figma's 30 between
 *  the card and Share. */
const SHARE_IMAGE_MARGIN = 30;

export type ReceiptProps = {
  isReceive?: boolean;
  currencyAmount?: string;
  satAmount?: string;
  currencyFeeAmount?: string;
  satFeeAmount?: string;
  /** The other side of the payment: on a send, where it went; on a receive, who sent it,
   *  when that is known (a Blink username). */
  counterParty?: string;
  /** On a receive, the invoice or address the payer paid. Recipient shows it instead of
   *  the owner's username, so the receipt reads like the payer's own. */
  paidTo?: string;
  createdAt?: number;
  paymentType?: PaymentDetailType;
  /** What the payer sent with the payment. Never a note to self: an on-chain payment's
   *  memo reaches no one but its sender, so on-chain shows no Message. */
  message?: string;
};

const formatPaymentType = ({
  blinkToBlinkLabel,
  paymentType,
}: {
  blinkToBlinkLabel: string;
  paymentType?: PaymentType | string;
}): string => {
  return paymentType === PaymentType.Intraledger ? blinkToBlinkLabel : (paymentType ?? '');
};

/**
 * The receipt a payment is shared as: the logo and one card, framed by the image's
 * margins. The send's receipt screen and the transaction details' Share both draw it,
 * so a payment reads the same from either.
 */
export const Receipt = React.forwardRef<ViewShotRef, ReceiptProps>(
  (
    {
      isReceive = false,
      currencyAmount,
      satAmount,
      currencyFeeAmount,
      satFeeAmount,
      counterParty,
      paidTo,
      createdAt,
      paymentType,
      message,
    },
    ref,
  ) => {
    const styles = useStyles();
    const {
      theme: { colors, mode },
    } = useTheme();
    const { LL } = useI18nContext();
    const { copyToClipboard } = useClipboard();
    const ownUsername = useOwnUsername() || LL.common.blinkUser();
    const Logo = mode === 'dark' ? LogoDarkMode : LogoLightMode;

    const sender = isReceive ? counterParty : ownUsername;
    /** The invoice, address or username the payment went to, in full; empty when it is
     *  the owner's own username. */
    const payee = isReceive ? paidTo : counterParty;
    const recipient = payee || (isReceive ? ownUsername : undefined);

    const formattedTime = createdAt
      ? formatUnixTimestampYMDHM({ timestampSeconds: createdAt })
      : '';

    /** Sats lead only when there is no display amount to lead with. With no fiat price the
     *  display currency is sats too, so a second line that repeats the first is dropped. */
    const amountTitle = currencyAmount || satAmount;
    const amountSubtitle = currencyAmount && satAmount !== currencyAmount ? satAmount : undefined;
    const feeText = currencyFeeAmount || satFeeAmount;
    const feeSubValue =
      currencyFeeAmount && satFeeAmount !== currencyFeeAmount ? satFeeAmount : undefined;
    const shownMessage = paymentType === PaymentType.Onchain ? '' : message?.trim();

    /** Tapping Recipient copies the payee in full, with no hint on the row. */
    const copyRecipient = payee
      ? () =>
          copyToClipboard({
            content: payee,
            message: LL.SendBitcoinConfirmationScreen.copiedDestination(),
          })
      : undefined;

    return (
      <ViewShot ref={ref} style={styles.viewShot}>
        <View style={styles.logoWrap}>
          <Logo width={176} height={53.4} viewBox={LOGO_ARTWORK_VIEW_BOX} />
        </View>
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
            text={sender}
            titleStyle={styles.rowTitle}
            key="sender"
            visible={Boolean(sender)}
          />
          <SuccessActionComponent
            title={LL.SendBitcoinScreen.recipient()}
            text={payee && paymentType ? receiptDestination(paymentType, payee) : recipient}
            titleStyle={styles.rowTitle}
            onPress={copyRecipient}
            key="recipient"
            visible={Boolean(recipient)}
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
            text={shownMessage}
            titleStyle={styles.rowTitle}
            key="message"
            visible={Boolean(shownMessage)}
          />
        </View>
      </ViewShot>
    );
  },
);

Receipt.displayName = 'Receipt';

const useStyles = makeStyles(({ colors }) => ({
  viewShot: {
    backgroundColor: colors.backgroundDefault,
    paddingHorizontal: 20,
    paddingBottom: SHARE_IMAGE_MARGIN,
  },
  logoWrap: {
    alignItems: 'center',
    paddingTop: SHARE_IMAGE_MARGIN,
    paddingBottom: 40,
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
}));
