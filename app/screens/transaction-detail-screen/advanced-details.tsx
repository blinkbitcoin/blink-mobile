import * as React from 'react';
import { Linking, Pressable } from 'react-native';

import { BlinkIcon } from '@app/components/atomic/blink-icon';
import { IconTextButton } from '@app/components/icon-text-button';
import { useI18nContext } from '@app/i18n/i18n-react';
import { radius } from '@app/rne-theme/radius';
import { testProps } from '@app/utils/testProps';
import { makeStyles, Text, useTheme } from '@rn-vui/themed';

import { DetailCard, DetailRow } from './detail-row';

const LIGHTNING_DECODER_URL = 'https://dev.blink.sv/decode?invoice=';

/** A value the payment doesn't have is empty, and its row is left out. */
export type AdvancedDetailsValues = {
  onChainAddress?: string | null;
  transactionHash?: string | null;
  sparkTransferId?: string | null;
  paymentHash?: string | null;
  preImage?: string | null;
  paymentRequest?: string | null;
  internalId?: string | null;
  /** The Bitcoin transaction or Spark transfer on its explorer, or "" */
  explorerUrl: string;
};

type AdvancedRow = { testID: string; label: string; value?: string | null };

type AdvancedDetailsProps = AdvancedDetailsValues & {
  /** Copies `content`, naming it `type` in the toast */
  onCopy: (type: string, content: string) => void;
};

export const hasAdvancedDetails = ({
  explorerUrl: _explorerUrl,
  ...values
}: AdvancedDetailsValues): boolean => Object.values(values).some(Boolean);

/**
 * The technical rows, folded under Advanced. Every row copies when tapped; one button
 * under them opens the payment: on its explorer, else the invoice in the decoder.
 */
export const AdvancedDetails = ({
  onChainAddress,
  transactionHash,
  sparkTransferId,
  paymentHash,
  preImage,
  paymentRequest,
  internalId,
  explorerUrl,
  onCopy,
}: AdvancedDetailsProps) => {
  const styles = useStyles();
  const {
    theme: { colors },
  } = useTheme();
  const { LL } = useI18nContext();
  const [open, setOpen] = React.useState(false);

  const allRows: AdvancedRow[] = [
    {
      testID: 'address',
      label: LL.TransactionDetailScreen.address(),
      value: onChainAddress,
    },
    {
      testID: 'transaction-id',
      label: LL.TransactionDetailScreen.transactionId(),
      value: transactionHash,
    },
    {
      testID: 'spark-transfer-id',
      label: LL.TransactionDetailScreen.sparkTransferId(),
      value: sparkTransferId,
    },
    { testID: 'hash', label: LL.TransactionDetailScreen.hash(), value: paymentHash },
    { testID: 'preimage', label: LL.common.preimageProofOfPayment(), value: preImage },
    {
      testID: 'payment-request',
      label: LL.common.paymentRequest(),
      value: paymentRequest,
    },
    {
      testID: 'internal-id',
      label: LL.TransactionDetailScreen.blinkInternalId(),
      value: internalId,
    },
  ];
  const rows = allRows.filter((row): row is AdvancedRow & { value: string } => Boolean(row.value));

  return (
    <>
      <Pressable
        style={styles.toggle}
        onPress={() => setOpen((isOpen) => !isOpen)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        {...testProps('advanced')}
        accessibilityLabel={LL.common.advanced()}
      >
        <BlinkIcon
          name={open ? 'caret-down' : 'caret-right'}
          size={16}
          color={colors.textOnBackground}
        />
        <Text type="p3">{LL.common.advanced()}</Text>
      </Pressable>

      {open && (
        <>
          <DetailCard>
            {rows.map(({ testID, label, value }) => (
              <DetailRow
                key={testID}
                technical
                testID={testID}
                label={label}
                value={value}
                onCopy={() => onCopy(label, value)}
              />
            ))}
          </DetailCard>
          {explorerUrl ? (
            <IconTextButton
              icon="arrow-square-out"
              label={LL.TransactionDetailScreen.openInExplorer()}
              onPress={() => Linking.openURL(explorerUrl)}
              style={styles.linkButton}
            />
          ) : paymentRequest ? (
            <IconTextButton
              icon="arrow-square-out"
              label={LL.TransactionDetailScreen.openInDecoder()}
              onPress={() => Linking.openURL(LIGHTNING_DECODER_URL + paymentRequest)}
              style={styles.linkButton}
            />
          ) : null}
        </>
      )}
    </>
  );
};

const useStyles = makeStyles(() => ({
  toggle: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
  },

  linkButton: {
    borderRadius: radius.default,
    paddingHorizontal: 20,
  },
}));
