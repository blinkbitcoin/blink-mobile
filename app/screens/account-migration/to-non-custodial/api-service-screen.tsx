import { BlinkPrimaryButton } from '@app/components/atomic/blink-primary-button';
import { BlinkSecondaryButton } from '@app/components/atomic/blink-secondary-button';
import { CloseHeader } from '@app/components/close-header';
import { IconHero } from '@app/components/icon-hero';
import { useContactSupport } from '@app/hooks/use-contact-support';
import { useI18nContext } from '@app/i18n/i18n-react';
import { MigrationStepLayout } from '@app/screens/account-migration/migration-step-layout';
import { testProps } from '@app/utils/testProps';
import { useTheme } from '@rn-vui/themed';
import type React from 'react';

type MigrationApiServiceScreenProps = {
  onContinue: () => void;
  onClose?: () => void;
};

export const MigrationApiServiceScreen: React.FC<MigrationApiServiceScreenProps> = ({
  onContinue,
  onClose,
}) => {
  const { LL } = useI18nContext();
  const {
    theme: { colors },
  } = useTheme();
  const { openSupport } = useContactSupport();

  /** A step reached with no way out draws the row without the control. */
  const isCloseHidden = !onClose;

  return (
    <MigrationStepLayout
      headerShown={false}
      header={
        <CloseHeader onClose={onClose} isHidden={isCloseHidden} testID="migration-api-close" />
      }
      footer={
        <>
          <BlinkPrimaryButton
            title={LL.AccountMigration.apiServiceContinueCta()}
            onPress={onContinue}
            {...testProps('migration-api-continue-cta')}
          />
          <BlinkSecondaryButton
            title={LL.AccountMigration.apiServiceContactCta()}
            onPress={openSupport}
            {...testProps('migration-api-contact-cta')}
          />
        </>
      }
    >
      <IconHero
        icon="key-outline"
        iconColor={colors.primary}
        title={LL.AccountMigration.apiServiceTitle()}
        subtitle={LL.AccountMigration.apiServiceBody()}
      />
    </MigrationStepLayout>
  );
};
