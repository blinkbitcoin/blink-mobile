import type * as React from 'react';

import { makeStyles, Text, useTheme } from '@rn-vui/themed';

import { BlinkIcon } from '@app/components/atomic/blink-icon';
import CustomModal from '@app/components/custom-modal/custom-modal';
import { useI18nContext } from '@app/i18n/i18n-react';

type TransactionNoteToSelfNoticeModalProps = {
  isVisible: boolean;
  onDismiss: () => void;
};

/** Tells a self-custodial user, once, that a note to self stays on this phone. */
export const TransactionNoteToSelfNoticeModal: React.FC<TransactionNoteToSelfNoticeModalProps> = ({
  isVisible,
  onDismiss,
}) => {
  const { LL } = useI18nContext();
  const styles = useStyles();
  const {
    theme: { colors },
  } = useTheme();

  return (
    <CustomModal
      isVisible={isVisible}
      toggleModal={onDismiss}
      image={<BlinkIcon accessible={false} name="info" size={52} color={colors.accent} />}
      title={LL.TransactionDetailScreen.noteToSelfNoticeTitle()}
      body={<Text style={styles.body}>{LL.TransactionDetailScreen.noteToSelfNoticeBody()}</Text>}
      primaryButtonTitle={LL.common.okay()}
      primaryButtonOnPress={onDismiss}
      closeIconButtonAccessibilityLabel={LL.common.close()}
    />
  );
};

const useStyles = makeStyles(({ colors }) => ({
  body: {
    fontSize: 16,
    lineHeight: 24,
    textAlign: 'center',
    color: colors.textOnBackground,
  },
}));
