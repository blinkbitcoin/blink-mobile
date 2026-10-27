import { useI18nContext } from '@app/i18n/i18n-react';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { makeStyles, useTheme } from '@rn-vui/themed';
import type React from 'react';

import { BlinkIconButton } from '../atomic/blink-icon-button';
import { headerRightNoGlass } from '../header-no-glass';

type HeaderCloseControlParams = {
  navigateTo?: keyof RootStackParamList;
  /** Replaces the navigation, for a screen that closes back to wherever it was opened
   *  from rather than to a fixed route. */
  onPress?: () => void;
  /** Greys the control out and ignores its presses, for a screen that holds the user
   *  for a while: the refusal shows instead of a tap that does nothing. */
  disabled?: boolean;
};

/** The options above resolve the route, so the button itself takes no default. */
type HeaderCloseButtonProps = HeaderCloseControlParams & {
  navigateTo: keyof RootStackParamList;
};

const HeaderCloseButton: React.FC<HeaderCloseButtonProps> = ({ navigateTo, onPress, disabled }) => {
  const styles = useStyles();
  const {
    theme: { colors },
  } = useTheme();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { LL } = useI18nContext();

  const handlePress = onPress ?? (() => navigation.navigate(navigateTo as never));

  return (
    <BlinkIconButton
      accessibilityLabel={LL.common.close()}
      onPress={handlePress}
      size="medium"
      name="close"
      backgroundColor={colors.grey5}
      style={styles.headerCloseButton}
      disabled={disabled}
    />
  );
};

// Spread into a screen's `options` to render the close button without the iOS 26
// Liquid Glass shared background. See header-no-glass.tsx. Intentionally the only
// export: a bare `headerRight: <close button>` would get the glass capsule back.
export const headerCloseControlOptions = ({
  navigateTo = 'Primary',
  onPress,
  disabled = false,
}: HeaderCloseControlParams = {}) =>
  headerRightNoGlass(() => (
    <HeaderCloseButton navigateTo={navigateTo} onPress={onPress} disabled={disabled} />
  ));

const useStyles = makeStyles(() => ({
  headerCloseButton: {
    marginRight: 20,
  },
}));
