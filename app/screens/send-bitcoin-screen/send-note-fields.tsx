import { NoteInput } from '@app/components/note-input';
import type { WalletCurrency } from '@app/graphql/generated';
import { useI18nContext } from '@app/i18n/i18n-react';
import { radius } from '@app/rne-theme/radius';
import { TRANSACTION_NOTE_TO_SELF_MAX_LENGTH } from '@app/types/transaction-note-to-self';
import { makeStyles } from '@rn-vui/themed';
import type React from 'react';

import type { SendNoteFields as Fields } from './note-to-self-fields';
import type { PaymentDetail } from './payment-details/index.types';

type Props = {
  paymentDetail: PaymentDetail<WalletCurrency>;
  setPaymentDetail: (paymentDetail: PaymentDetail<WalletCurrency>) => void;
  fields: Fields;
  noteToSelf: string;
  setNoteToSelf: (noteToSelf: string) => void;
  disabled: boolean;
};

/** The amount step's note fields: the note sent with the payment, then the note to self. */
export const SendNoteFields: React.FC<Props> = ({
  paymentDetail,
  setPaymentDetail,
  fields,
  noteToSelf,
  setNoteToSelf,
  disabled,
}) => {
  const { LL } = useI18nContext();
  const styles = useStyles();

  return (
    <>
      {fields.showsMemo && (
        <NoteInput
          onChangeText={(text) =>
            paymentDetail.setMemo && setPaymentDetail(paymentDetail.setMemo(text))
          }
          value={paymentDetail.memo || ''}
          editable={paymentDetail.canSetMemo && !disabled}
          placeholder={fields.memoIsNoteToSelf ? LL.SendBitcoinScreen.addNoteToSelf() : undefined}
          showIcon={!fields.isInvoiceMemo}
          big={false}
          iconSize={16}
          fontSize={14}
          style={styles.noteField}
        />
      )}
      {fields.asksNoteToSelf && (
        <NoteInput
          onChangeText={setNoteToSelf}
          value={noteToSelf}
          editable={!disabled}
          placeholder={LL.SendBitcoinScreen.addNoteToSelf()}
          maxLength={TRANSACTION_NOTE_TO_SELF_MAX_LENGTH}
          limitBorder
          big={false}
          iconSize={16}
          fontSize={14}
          style={styles.noteField}
        />
      )}
    </>
  );
};

const useStyles = makeStyles(() => ({
  /** Same height as the priority row above it, as drawn. */
  noteField: {
    minHeight: 42,
    borderRadius: radius.default,
    paddingVertical: 8,
    paddingLeft: 14,
    paddingRight: 10,
  },
}));
