import { BlinkIconButton } from '@app/components/atomic/blink-icon-button';
import {
  HEADER_ICON_BUTTON_TOUCH_PADDING,
  headerIconButtonTouchPaddingAbove,
} from '@app/components/header-no-glass';
import { useI18nContext } from '@app/i18n/i18n-react';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import { testProps } from '@app/utils/testProps';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { makeStyles, useTheme } from '@rn-vui/themed';
import React from 'react';
import { View } from 'react-native';

type CloseHeaderProps = {
  /** Where the control leads. Defaults to leaving the flow for the home tabs. */
  onClose?: () => void;
  /** Draws the row without the control, for a screen that must not be left: the row
   *  keeps its height, so the screen holds the same layout as one that offers the exit. */
  isHidden?: boolean;
  testID: string;
};

/**
 * A flow's top-right close control, drawn in the screen rather than the navigation
 * header.
 *
 * The header route positions its items by the native bar's own rules, which differ
 * per platform and cannot be matched to a screen's padding. Owning the row is what
 * lets a flow sit its close control on the same margin as everything else on the
 * screen. The account migration and the card investment both draw theirs with this.
 */
export const CloseHeader: React.FC<CloseHeaderProps> = ({ onClose, isHidden = false, testID }) => {
  const styles = useStyles();
  const { LL } = useI18nContext();
  const {
    theme: { colors },
  } = useTheme();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const leaveFlow = React.useCallback(() => navigation.navigate('Primary'), [navigation]);

  return (
    <View style={styles.header}>
      {isHidden ? null : (
        <BlinkIconButton
          name="close"
          size="medium"
          backgroundColor={colors.surfaceInteractive}
          onPress={onClose ?? leaveFlow}
          touchPadding={headerIconButtonTouchPaddingAbove}
          {...testProps(testID)}
          accessibilityLabel={LL.common.close()}
        />
      )}
    </View>
  );
};

const useStyles = makeStyles(() => ({
  header: {
    minHeight: 44,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    // The touch box grows into the padding above and beside the close button, so the
    // button and the 44dp row stay where they were.
    paddingLeft: 20,
    paddingRight: 20 - HEADER_ICON_BUTTON_TOUCH_PADDING,
    paddingTop: 10 - HEADER_ICON_BUTTON_TOUCH_PADDING,
  },
}));
