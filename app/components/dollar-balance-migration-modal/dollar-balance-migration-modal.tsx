import { BlinkIcon } from '@app/components/atomic/blink-icon';
import { useI18nContext } from '@app/i18n/i18n-react';
import { makeStyles, Text, useTheme } from '@rn-vui/themed';
import type * as React from 'react';

import CustomModal from '../custom-modal/custom-modal';

type DollarBalanceMigrationModalProps = {
  isVisible: boolean;
  toggleModal: () => void;
  /** Runs the in-app dollar-to-bitcoin conversion: the modal's only action, since emptying
   *  the dollar balance is the one way forward and every affected user, restricted regions
   *  included, can now do it here. */
  onTransfer: () => void;
  /** Off where there is no way back but the conversion, e.g. the commit screen, so the only
   *  exit is Transfer. */
  showCloseIconButton?: boolean;
  /** Copy overrides so sibling drain flows (the Anon switch) reuse the same shell. */
  title?: string;
  body?: string;
};

export const DollarBalanceMigrationModal: React.FC<DollarBalanceMigrationModalProps> = ({
  isVisible,
  toggleModal,
  onTransfer,
  showCloseIconButton = true,
  title,
  body,
}) => {
  const { LL } = useI18nContext();
  const styles = useStyles();
  const {
    theme: { colors },
  } = useTheme();

  return (
    <CustomModal
      isVisible={isVisible}
      toggleModal={toggleModal}
      image={<BlinkIcon accessible={false} name="warning" size={80} color={colors.warning} />}
      title={title ?? LL.AccountMigration.dollarBalanceModal.title()}
      body={
        <Text style={styles.body}>{body ?? LL.AccountMigration.dollarBalanceModal.body()}</Text>
      }
      primaryButtonTitle={LL.common.transfer()}
      primaryButtonOnPress={onTransfer}
      showCloseIconButton={showCloseIconButton}
    />
  );
};

const useStyles = makeStyles(({ colors }) => ({
  body: {
    fontSize: 16,
    lineHeight: 22,
    textAlign: 'center',
    color: colors.textOnBackground,
  },
}));
