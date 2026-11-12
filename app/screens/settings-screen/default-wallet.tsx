import { gql } from '@apollo/client';
import { BlinkInfo } from '@app/components/atomic/blink-info';
import {
  useAccountUpdateDefaultWalletIdMutation,
  useSetDefaultWalletScreenQuery,
  WalletCurrency,
} from '@app/graphql/generated';
import { useIsAuthed } from '@app/graphql/is-authed-context';
import { getBtcWallet, getUsdWallet } from '@app/graphql/wallets-utils';
import { useAccountRegistry } from '@app/hooks/use-account-registry';
import { useDollarBalanceRestrictionGuard } from '@app/hooks/use-dollar-balance-restriction-guard';
import { useI18nContext } from '@app/i18n/i18n-react';
import { usePersistentStateContext } from '@app/store/persistent-state';
import {
  getSelfCustodialDefaultCurrency,
  withSelfCustodialDefaultCurrency,
} from '@app/store/persistent-state/self-custodial-default-currency';
import { AccountType } from '@app/types/wallet';
import { labelledTestProps, testProps } from '@app/utils/testProps';
import { Divider, Icon, ListItem, makeStyles, Text, useTheme } from '@rn-vui/themed';
import * as React from 'react';
import { ActivityIndicator, TouchableOpacity, View } from 'react-native';
import { Screen } from '../../components/screen';

gql`
  mutation accountUpdateDefaultWalletId($input: AccountUpdateDefaultWalletIdInput!) {
    accountUpdateDefaultWalletId(input: $input) {
      errors {
        message
      }
      account {
        id
        defaultWalletId
      }
    }
  }

  query setDefaultWalletScreen {
    me {
      id
      defaultAccount {
        id
        defaultWalletId
        wallets {
          id
          balance
          walletCurrency
        }
      }
    }
  }
`;

type WalletOption = {
  key: string;
  name: string;
  isSelected: boolean;
  disabled?: boolean;
  onSelect: () => void;
};

type DefaultWalletPickerProps = {
  options: readonly WalletOption[];
  info: string;
};

const DefaultWalletPicker: React.FC<DefaultWalletPickerProps> = ({ options, info }) => {
  const styles = useStyles();
  const {
    theme: { colors },
  } = useTheme();

  return (
    <>
      <View style={styles.walletsContainer}>
        {options.map((option, index) => {
          const isLast = index === options.length - 1;
          return (
            <React.Fragment key={option.key}>
              <Divider color={colors.neutral} />
              <TouchableOpacity
                onPress={option.onSelect}
                activeOpacity={0.7}
                {...labelledTestProps(option.name)}
              >
                <ListItem
                  containerStyle={[
                    styles.listItemContainer,
                    option.disabled && styles.disabledOption,
                  ]}
                >
                  <View>
                    {option.isSelected ? (
                      <Icon
                        name="checkmark-circle"
                        size={20}
                        color={colors.staticSuccess}
                        type="ionicon"
                      />
                    ) : (
                      <View style={styles.listSeparator} />
                    )}
                  </View>
                  <ListItem.Content>
                    <ListItem.Title style={styles.itemTitle}>
                      <Text type="p2">{option.name}</Text>
                    </ListItem.Title>
                  </ListItem.Content>
                </ListItem>
              </TouchableOpacity>
              {isLast && <Divider color={colors.neutral} />}
            </React.Fragment>
          );
        })}
      </View>
      <View style={styles.containerInfo}>
        <BlinkInfo>{info}</BlinkInfo>
      </View>
    </>
  );
};

const CustodialDefaultWallet: React.FC = () => {
  const { LL } = useI18nContext();
  const isAuthed = useIsAuthed();

  const [newDefaultWalletId, setNewDefaultWalletId] = React.useState('');

  const { data } = useSetDefaultWalletScreenQuery({
    fetchPolicy: 'cache-first',
    skip: !isAuthed,
  });

  const btcWalletId = getBtcWallet(data?.me?.defaultAccount?.wallets)?.id;
  const usdWalletId = getUsdWallet(data?.me?.defaultAccount?.wallets)?.id;
  const defaultWalletId = data?.me?.defaultAccount?.defaultWalletId;

  const [accountUpdateDefaultWallet, { loading }] = useAccountUpdateDefaultWalletIdMutation();

  if (!usdWalletId || !btcWalletId) {
    return <Text>{'missing walletIds'}</Text>;
  }

  const handleSetDefaultWallet = async (id: string) => {
    if (loading || id === defaultWalletId) return;
    await accountUpdateDefaultWallet({ variables: { input: { walletId: id } } });
    setNewDefaultWalletId(id);
  };

  const selectedWalletId = newDefaultWalletId || defaultWalletId || '';

  const options: readonly WalletOption[] = [
    {
      key: btcWalletId,
      name: LL.common.bitcoin(),
      isSelected: selectedWalletId === btcWalletId,
      onSelect: () => handleSetDefaultWallet(btcWalletId),
    },
    {
      key: usdWalletId,
      name: LL.common.dollarStablesats(),
      isSelected: selectedWalletId === usdWalletId,
      onSelect: () => handleSetDefaultWallet(usdWalletId),
    },
  ];

  const info =
    selectedWalletId === usdWalletId
      ? LL.DefaultWalletScreen.infoUsd()
      : LL.DefaultWalletScreen.infoBtc();

  return <DefaultWalletPicker options={options} info={info} />;
};

const SelfCustodialDefaultWallet: React.FC = () => {
  const { LL } = useI18nContext();
  const { persistentState, updateState } = usePersistentStateContext();

  const selectedCurrency = getSelfCustodialDefaultCurrency(persistentState);

  // The Dollar account cannot be set as the default in self-custodial mode, but
  // tapping it still surfaces its description. Track which description to show
  // independently from the actual default currency.
  const [descriptionCurrency, setDescriptionCurrency] = React.useState<'BTC' | 'USD'>(
    selectedCurrency,
  );

  const setCurrency = (currency: 'BTC' | 'USD') => {
    updateState((prev) => prev && withSelfCustodialDefaultCurrency(prev, currency));
  };

  const options: readonly WalletOption[] = [
    {
      key: WalletCurrency.Btc,
      name: LL.common.bitcoin(),
      isSelected: selectedCurrency === WalletCurrency.Btc,
      onSelect: () => {
        setDescriptionCurrency('BTC');
        setCurrency('BTC');
      },
    },
    {
      key: WalletCurrency.Usd,
      name: LL.common.dollarStablecoin(),
      isSelected: selectedCurrency === WalletCurrency.Usd,
      disabled: true,
      onSelect: () => setDescriptionCurrency('USD'),
    },
  ];

  const info =
    descriptionCurrency === 'USD'
      ? LL.DefaultWalletScreen.infoUsdSelfCustodial()
      : LL.DefaultWalletScreen.infoBtc();

  return <DefaultWalletPicker options={options} info={info} />;
};

export const DefaultWalletScreen: React.FC = () => {
  const { isGated, isRegionPending } = useDollarBalanceRestrictionGuard();

  /** A refusal is already navigating the user away, so there is nothing to render. */
  if (isGated) return null;

  /** The wait is not a refusal: rendering the picker before the verdict would offer a
   *  dollar default the region may be about to withdraw. */
  if (isRegionPending) return <DefaultWalletRegionPending />;

  return <DefaultWalletScreenContent />;
};

const DefaultWalletRegionPending: React.FC = () => {
  const styles = useStyles();
  const {
    theme: { colors },
  } = useTheme();

  return (
    <Screen preset="fixed">
      <View style={styles.regionPendingContainer}>
        <ActivityIndicator
          size="large"
          color={colors.accent}
          {...testProps('default-wallet-region-pending')}
        />
      </View>
    </Screen>
  );
};

const DefaultWalletScreenContent: React.FC = () => {
  const { activeAccount } = useAccountRegistry();
  const isSelfCustodial = activeAccount?.type === AccountType.SelfCustodial;

  return (
    <Screen preset="scroll">
      {isSelfCustodial ? <SelfCustodialDefaultWallet /> : <CustodialDefaultWallet />}
    </Screen>
  );
};

const useStyles = makeStyles(({ colors }) => ({
  regionPendingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  walletsContainer: {
    marginHorizontal: 16,
    marginTop: 16,
  },
  listItemContainer: {
    backgroundColor: colors.transparent,
    paddingVertical: 16,
    paddingHorizontal: 16,
  },
  disabledOption: {
    opacity: 0.5,
  },
  itemTitle: {
    fontSize: 16,
  },
  containerInfo: {
    marginHorizontal: 20,
    marginTop: 34,
    marginBottom: 32,
  },
  listSeparator: {
    width: 20,
    height: 20,
  },
}));
