import type { WalletCurrency } from '@app/graphql/generated';
import { useI18nContext } from '@app/i18n/i18n-react';
import { timing } from '@app/rne-theme/timing';
import { ListItem, makeStyles, Text, useTheme } from '@rn-vui/themed';
import type * as React from 'react';
import { Platform, View } from 'react-native';
import Modal from 'react-native-modal';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlinkIcon } from '../atomic/blink-icon';
import { BlinkIconButton } from '../atomic/blink-icon-button';

export type ExpirationTimeModalProps = {
  value?: string | number;
  walletCurrency: WalletCurrency;
  onSetExpirationTime?: (expirationTime: number) => void;
  isOpen: boolean;
  close: () => void;
};

export const ExpirationTimeModal: React.FC<ExpirationTimeModalProps> = ({
  value,
  onSetExpirationTime,
  walletCurrency,
  isOpen,
  close,
}) => {
  const {
    theme: { colors },
  } = useTheme();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const { LL } = useI18nContext();

  const btcExpirationList = [
    {
      name: `24 ${LL.common.hours()}`,
      minutes: 24 * 60, // 1440
    },
    {
      name: `12 ${LL.common.hours()}`,
      minutes: 12 * 60, // 720
    },
    {
      name: `4 ${LL.common.hours()}`,
      minutes: 4 * 60, // 240
    },
    {
      name: `1 ${LL.common.hour()}`,
      minutes: 60,
    },
  ];

  const usdExpirationList = [
    {
      name: `5 ${LL.common.minutes()}`,
      minutes: 5,
    },
  ];
  const expirationList = walletCurrency === 'USD' ? usdExpirationList : btcExpirationList;

  return (
    <Modal
      isVisible={isOpen}
      coverScreen={true}
      style={styles.modal}
      animationInTiming={timing.quick}
    >
      <View
        style={[
          styles.amountInputScreenContainer,
          Platform.OS === 'ios' && { paddingTop: insets.top },
        ]}
      >
        <View style={styles.headerContainer}>
          <Text type={'h1'}>{LL.common.expirationTime()}</Text>
          <BlinkIconButton
            accessibilityLabel={LL.common.close()}
            iconOnly={true}
            size={'medium'}
            name="close"
            onPress={close}
          />
        </View>
        {expirationList.map(({ name, minutes }) => (
          <ListItem
            key={minutes}
            onPress={() => (onSetExpirationTime ? onSetExpirationTime(minutes) : null)}
            bottomDivider
          >
            {value === minutes ? (
              <BlinkIcon name="check-circle" size={18} color={colors.staticSuccess} />
            ) : (
              <View style={styles.emptySpacer} />
            )}
            <ListItem.Content>
              <ListItem.Title>{name}</ListItem.Title>
            </ListItem.Content>
          </ListItem>
        ))}
      </View>
    </Modal>
  );
};

const useStyles = makeStyles(({ colors }) => ({
  amountInputScreenContainer: {
    flex: 1,
  },
  modal: {
    backgroundColor: colors.backgroundDefault,
    margin: 0,
  },
  headerContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    borderBottomColor: colors.accent3,
    borderBottomWidth: 1,
  },
  emptySpacer: {
    width: 18,
  },
}));
