import type { Key } from '@app/components/amount-input-screen/number-pad-reducer';
import { BlinkIcon } from '@app/components/atomic/blink-icon';
import { CurrencyKeyboard } from '@app/components/currency-keyboard';
import { makeStyles, Text, useTheme } from '@rn-vui/themed';
import type * as React from 'react';
import { View } from 'react-native';

export type AmountInputScreenUIProps = {
  errorMessage?: string;
  onKeyPress: (key: Key) => boolean;
  disabledKeys?: ReadonlySet<Key>;
  disabled?: boolean;
};

export const AmountInputScreenUI: React.FC<AmountInputScreenUIProps> = ({
  errorMessage,
  onKeyPress,
  disabledKeys,
  disabled = false,
}) => {
  const styles = useStyles();
  const {
    theme: { colors },
  } = useTheme();

  const hasError = Boolean(errorMessage);

  return (
    <View style={styles.container}>
      <View style={styles.errorRow}>
        <BlinkIcon
          accessible={false}
          name="warning"
          size={14}
          color={hasError ? colors.error : 'transparent'}
        />
        <Text type="p3" color={hasError ? colors.error : 'transparent'}>
          {errorMessage || ' '}
        </Text>
      </View>
      <View style={styles.keyboardContainer}>
        <CurrencyKeyboard onPress={onKeyPress} disabledKeys={disabledKeys} disabled={disabled} />
      </View>
    </View>
  );
};

const useStyles = makeStyles(() => ({
  container: { alignSelf: 'stretch' },
  errorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 3,
  },
  keyboardContainer: {
    alignSelf: 'stretch',
  },
}));
