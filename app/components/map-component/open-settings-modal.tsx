import { BlinkIcon } from '@app/components/atomic/blink-icon';
import CustomModal from '@app/components/custom-modal/custom-modal';
import { useI18nContext } from '@app/i18n/i18n-react';
import { makeStyles, Text, useTheme } from '@rn-vui/themed';
import React from 'react';
import { View } from 'react-native';
import { openSettings } from 'react-native-permissions';

/*
  the forwardRef and useImperativeHandle (in the parent) are used here to toggle the modal
  without causing a re-render of the parent, which would cause the mega-heavy MapView to rerender,
  and would result in wrecking the modal enter animation
*/

export type OpenSettingsElement = { toggleVisibility: () => void };

export const OpenSettingsModal = React.forwardRef<OpenSettingsElement, Record<never, never>>(
  function ConfirmDialog(_, ref): React.JSX.Element {
    const styles = useStyles();
    const {
      theme: { colors },
    } = useTheme();
    const { LL } = useI18nContext();

    const [isVisible, toggleVisible] = React.useState<boolean>(false);

    React.useImperativeHandle(ref, () => ({
      toggleVisibility() {
        toggleVisible(!isVisible);
      },
    }));

    async function navToSettings() {
      toggleVisible(false);
      await openSettings();
    }

    return (
      <CustomModal
        isVisible={isVisible}
        toggleModal={() => toggleVisible(!isVisible)}
        title={LL.MapScreen.navToSettingsTitle()}
        image={<BlinkIcon accessible={false} name="info" size={100} color={colors.accent} />}
        body={
          <View style={styles.body}>
            <Text type={'p2'} style={styles.warningText}>
              {LL.MapScreen.navToSettingsText()}
            </Text>
          </View>
        }
        primaryButtonOnPress={navToSettings}
        primaryButtonTitle={LL.MapScreen.openSettings()}
        secondaryButtonTitle={LL.common.back()}
        secondaryButtonOnPress={() => toggleVisible(!isVisible)}
      />
    );
  },
);

const useStyles = makeStyles(() => ({
  warningText: {
    textAlign: 'center',
  },
  body: {
    rowGap: 12,
  },
}));
