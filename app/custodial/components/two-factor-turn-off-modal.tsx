import { BlinkIcon } from '@app/components/atomic/blink-icon';
import CustomModal from '@app/components/custom-modal/custom-modal';
import { useI18nContext } from '@app/i18n/i18n-react';
import { testProps } from '@app/utils/testProps';
import { makeStyles, Text, useTheme } from '@rn-vui/themed';
import type React from 'react';

type TwoFactorTurnOffModalProps = {
  isVisible: boolean;
  /** Keep me protected, the X, the backdrop and the Android back: nothing changes. */
  onKeepProtected: () => void;
  /** On to the authenticator's code, which turns it off. */
  onContinue: () => void;
  /** Once the modal is off the screen. */
  onHidden?: () => void;
};

/** Asked before the authenticator is turned off where it is not mandatory: it can be,
 *  but Blink recommends against it. */
export const TwoFactorTurnOffModal: React.FC<TwoFactorTurnOffModalProps> = ({
  isVisible,
  onKeepProtected,
  onContinue,
  onHidden,
}) => {
  const styles = useStyles();
  const {
    theme: { colors },
  } = useTheme();
  const { LL } = useI18nContext();

  return (
    <CustomModal
      isVisible={isVisible}
      toggleModal={onKeepProtected}
      showCloseIconButton={true}
      image={<BlinkIcon accessible={false} name="info" size={52} color={colors.accent} />}
      title={LL.TwoFactorTurnOff.modalTitle()}
      body={<Text style={styles.description}>{LL.TwoFactorTurnOff.modalBody()}</Text>}
      primaryButtonTitle={LL.TwoFactorTurnOff.keepProtected()}
      primaryButtonOnPress={onKeepProtected}
      secondaryButtonTitle={LL.common.continue()}
      secondaryButtonOnPress={onContinue}
      onModalHide={onHidden}
      {...testProps('two-factor-turn-off-modal')}
    />
  );
};

const useStyles = makeStyles(({ colors }) => ({
  description: {
    textAlign: 'center',
    fontSize: 16,
    lineHeight: 22,
    color: colors.textOnBackground,
    marginBottom: 20,
  },
}));
