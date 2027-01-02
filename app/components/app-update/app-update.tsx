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
  /** The mandatory update's dismissals left, the one the user is looking at included. */
  remainingDismissals: number;
  onDismiss: () => void;
  onUpdate: () => void;
};

/**
 * The update prompt: suggested while the build is older than the current one, mandatory
 * once it is older than the minimum supported. The mandatory modal is waved away a set
 * number of times, one per session; once none is left, the Update required screen takes
 * its place.
 */
export const AppUpdateModal: React.FC<AppUpdateModalProps> = ({
  prompt,
  isVisible,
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
      showCloseIconButton
      image={
        isMandatory ? (
          <BlinkIcon
            accessible={false}
            name="warning"
            size={52}
            color={colors.warning}
            {...testProps('app-update-mandatory-icon')}
          />
        ) : (
          <BlinkIcon
            accessible={false}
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
      secondaryButtonTitle={LL.common.later()}
      secondaryButtonOnPress={onDismiss}
      {...testProps(isMandatory ? 'app-update-mandatory-modal' : 'app-update-optional-modal')}
    />
  );
};

/** Marks where the bold count goes in the translated sentence, so each locale keeps its
 *  own word order. */
const TIMES_SLOT = '\u0000';

/** The two-factor modal's countdown: what is left, the dismissal the user is looking at
 *  included. */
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
  // biome-ignore lint/correctness/noReactNativeRawText: the caller renders this inside the modal body's Text, so these strings are already in a Text
  return <>{`${notSupported} ${LL.AppUpdate.dismissLast()}`}</>;
};

const useStyles = makeStyles(({ colors }) => ({
  description: {
    textAlign: 'center',
    color: colors.textOnBackground,
    marginBottom: 20,
  },
}));
