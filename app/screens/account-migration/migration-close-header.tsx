import { BlinkIconButton } from '@app/components/atomic/blink-icon-button';
import { useI18nContext } from '@app/i18n/i18n-react';
import { testProps } from '@app/utils/testProps';

import { makeStyles, useTheme } from '@rn-vui/themed';
import type React from 'react';
import { View } from 'react-native';

type MigrationCloseHeaderProps = {
  onClose?: () => void;
  testID: string;
};

/**
 * The flow's top-right close control: the row keeps its fixed height even without an
 * onClose, so gated screens hold the same layout as closable ones.
 */
export const MigrationCloseHeader: React.FC<MigrationCloseHeaderProps> = ({ onClose, testID }) => {
  const styles = useStyles();
  const { LL } = useI18nContext();
  const {
    theme: { colors },
  } = useTheme();

  return (
    <View style={styles.header}>
      {onClose ? (
        <BlinkIconButton
          name="close"
          size="medium"
          backgroundColor={colors.grey5}
          onPress={onClose}
          {...testProps(testID)}
          accessibilityLabel={LL.common.close()}
        />
      ) : null}
    </View>
  );
};

const useStyles = makeStyles(() => ({
  header: {
    minHeight: 44,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 10,
  },
}));
