import { BlinkIcon } from '@app/components/atomic/blink-icon';
import CustomModal from '@app/components/custom-modal/custom-modal';
import { useI18nContext } from '@app/i18n/i18n-react';
import { NoteToSelfNotice } from '@app/types/transaction-note-to-self';
import { makeStyles, Text, useTheme } from '@rn-vui/themed';
import * as React from 'react';
import { Platform } from 'react-native';

type TransactionNoteToSelfNoticeModalProps = {
  /** The version to show, or null when closed. */
  notice: NoteToSelfNotice | null;
  onDismiss: () => void;
  /** "Turn on backup": called once the popup has closed, so a screen can open over it. */
  onTurnOnBackup: () => void;
};

/**
 * Tells a self-custodial user where their notes to self live. Without a cloud backup: they
 * stay on this phone, with "Turn on backup" (Figma 33654:130297). With one: they are backed up
 * (Figma 34630:91348).
 */
export const TransactionNoteToSelfNoticeModal: React.FC<TransactionNoteToSelfNoticeModalProps> = ({
  notice,
  onDismiss,
  onTurnOnBackup,
}) => {
  const { LL } = useI18nContext();
  const styles = useStyles();
  const {
    theme: { colors },
  } = useTheme();

  // Keeps the closing popup's content while it animates out.
  const [lastNotice, setLastNotice] = React.useState<NoteToSelfNotice>(
    NoteToSelfNotice.OnThisPhone,
  );
  if (notice && notice !== lastNotice) setLastNotice(notice);
  const isBackedUp = (notice ?? lastNotice) === NoteToSelfNotice.BackedUp;

  const isTurnOnBackupPendingRef = React.useRef(false);
  const turnOnBackup = () => {
    isTurnOnBackupPendingRef.current = true;
    onDismiss();
  };
  const onModalHide = () => {
    if (!isTurnOnBackupPendingRef.current) return;
    isTurnOnBackupPendingRef.current = false;
    onTurnOnBackup();
  };

  return (
    <CustomModal
      isVisible={notice !== null}
      toggleModal={onDismiss}
      image={
        isBackedUp ? (
          <BlinkIcon accessible={false} name="cloud" size={52} color={colors.success} />
        ) : (
          <BlinkIcon accessible={false} name="info" size={52} color={colors.accent} />
        )
      }
      title={
        isBackedUp
          ? LL.TransactionDetailScreen.noteToSelfNoticeBackedUpTitle()
          : LL.TransactionDetailScreen.noteToSelfNoticeTitle()
      }
      body={
        <Text style={styles.body}>
          {isBackedUp
            ? LL.TransactionDetailScreen.noteToSelfNoticeBackedUpBody({
                // The provider the cloud backup screens name on this platform
                provider:
                  Platform.OS === 'ios'
                    ? LL.BackupScreen.BackupMethod.appleICloud()
                    : LL.BackupScreen.BackupMethod.googleDrive(),
              })
            : LL.TransactionDetailScreen.noteToSelfNoticeBody()}
        </Text>
      }
      primaryButtonTitle={
        isBackedUp ? LL.common.okay() : LL.TransactionDetailScreen.noteToSelfNoticeTurnOnBackup()
      }
      primaryButtonOnPress={isBackedUp ? onDismiss : turnOnBackup}
      secondaryButtonTitle={isBackedUp ? undefined : LL.common.close()}
      secondaryButtonOnPress={isBackedUp ? undefined : onDismiss}
      closeIconButtonAccessibilityLabel={LL.common.close()}
      onModalHide={onModalHide}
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
