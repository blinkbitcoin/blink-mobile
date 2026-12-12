import { useI18nContext } from '@app/i18n/i18n-react';
import { testProps } from '@app/utils/testProps';
import { makeStyles, Text, useTheme } from '@rn-vui/themed';
import type * as React from 'react';

import { BlinkIcon } from '../atomic/blink-icon';
import CustomModal from '../custom-modal/custom-modal';
import { UpdatePrompt } from './app-update.logic';

type AppUpdateModalProps = {
  prompt: UpdatePrompt;
  isVisible: boolean;
  /** Whether the X, the backdrop, the Android back and Later still close it. */
  isDismissible: boolean;
  /** The mandatory update's dismissals left, the one the user is looking at included. */
  remainingDismissals: number;
  onDismiss: () => void;
  onUpdate: () => void;
};

/**
 * The update prompt: suggested while the build is older than the current one, mandatory
 * once it is older than the minimum supported. The mandatory modal is waved away a set
 * number of times, one per session, and then takes no close at all.
 */
export const AppUpdateModal: React.FC<AppUpdateModalProps> = ({
  prompt,
  isVisible,
  isDismissible,
  remainingDismissals,
  onDismiss,
  onUpdate,
}) => {
  const styles = useStyles();
  const {
    theme: { colors },
  } = useTheme();
  const { LL } = useI18nContext();

  const isMandatory = prompt === UpdatePrompt.Mandatory;

  return (
    <CustomModal
      isVisible={isVisible && prompt !== UpdatePrompt.None}
      toggleModal={onDismiss}
      showCloseIconButton={isDismissible}
      dismissable={isDismissible}
      image={
        isMandatory ? (
          <BlinkIcon
            name="warning"
            size={52}
            color={colors.warning}
            {...testProps('app-update-mandatory-icon')}
          />
        ) : (
          <BlinkIcon
            name="caret-up-circle"
            size={52}
            color={colors.accent}
            {...testProps('app-update-optional-icon')}
          />
        )
      }
      title={LL.AppUpdate.title()}
      body={
        <Text type="p2" style={styles.description}>
          {isMandatory ? (
            <MandatoryDescription remainingDismissals={remainingDismissals} />
          ) : (
            LL.AppUpdate.optionalDescription()
          )}
        </Text>
      }
      primaryButtonTitle={LL.AppUpdate.updateNow()}
      primaryButtonOnPress={onUpdate}
      secondaryButtonTitle={isDismissible ? LL.common.later() : undefined}
      secondaryButtonOnPress={isDismissible ? onDismiss : undefined}
      {...testProps(isMandatory ? 'app-update-mandatory-modal' : 'app-update-optional-modal')}
    />
  );
};

/** Marks where the bold count goes in the translated sentence, so each locale keeps its
 *  own word order. */
const TIMES_SLOT = '\u0000';

/** The two-factor modal's countdown: what is left, the dismissal the user is looking at
 *  included, and nothing once none is left. */
const MandatoryDescription: React.FC<{ remainingDismissals: number }> = ({
  remainingDismissals,
}) => {
  const { LL } = useI18nContext();
  const notSupported = LL.AppUpdate.versionNotSupported();

  if (remainingDismissals >= 2) {
    const [before, after = ''] = LL.AppUpdate.dismissModalTimes({
      times: TIMES_SLOT,
    }).split(TIMES_SLOT);
    return (
      <>
        {/* biome-ignore lint/correctness/noReactNativeRawText: the caller renders this inside the modal body's Text, so these strings are already in a Text */}
        {`${notSupported} ${before}`}
        <Text type="p2" bold>
          {LL.AppUpdate.twoMoreTimes()}
        </Text>
        {after}
      </>
    );
  }
  if (remainingDismissals === 1) {
    // biome-ignore lint/correctness/noReactNativeRawText: the caller renders this inside the modal body's Text, so these strings are already in a Text
    return <>{`${notSupported} ${LL.AppUpdate.dismissLast()}`}</>;
  }
  return <>{notSupported}</>;
};

const useStyles = makeStyles(({ colors }) => ({
  description: {
    textAlign: 'center',
    color: colors.textOnBackground,
    marginBottom: 20,
  },
}));
