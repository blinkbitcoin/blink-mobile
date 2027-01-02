import { gql } from '@apollo/client';
import { BlinkIcon } from '@app/components/atomic/blink-icon';
import { MenuSelect, MenuSelectItem } from '@app/components/menu-select';
import { useCurrencyList } from '@app/hooks/use-currency-list';
import { useEffectiveDisplayCurrency } from '@app/hooks/use-effective-display-currency';
import { useI18nContext } from '@app/i18n/i18n-react';
import type { DisplayCurrencyEntry } from '@app/types/currency';
import { labelledTestProps } from '@app/utils/testProps';
import { toastShow } from '@app/utils/toast';
import { makeStyles, SearchBar, Text } from '@rn-vui/themed';
import * as React from 'react';
import { useCallback } from 'react';
import { ActivityIndicator, Keyboard, TouchableOpacity, View } from 'react-native';
import { Screen } from '../../components/screen';

gql`
  mutation accountUpdateDisplayCurrency($input: AccountUpdateDisplayCurrencyInput!) {
    accountUpdateDisplayCurrency(input: $input) {
      errors {
        message
      }
      account {
        id
        displayCurrency
      }
    }
  }
`;

export const DisplayCurrencyScreen: React.FC = () => {
  const styles = useStyles();

  const { LL } = useI18nContext();

  const { displayCurrency, setDisplayCurrency } = useEffectiveDisplayCurrency();

  const { currencyList, loading } = useCurrencyList();

  const [newCurrency, setNewCurrency] = React.useState('');
  const [searchText, setSearchText] = React.useState('');
  // null shows the full list in API order; a search replaces it with its matches.
  const [searchResult, setSearchResult] = React.useState<DisplayCurrencyEntry[] | null>(null);

  // A new list shows in full again, in API order.
  const [prevCurrencyList, setPrevCurrencyList] = React.useState(currencyList);
  if (currencyList !== prevCurrencyList) {
    setPrevCurrencyList(currencyList);
    if (currencyList.length) setSearchResult(null);
  }

  const matchingCurrencies = searchResult ?? currencyList.slice();

  const reset = () => {
    setSearchText('');
    setSearchResult(null);
  };

  const updateMatchingCurrency = useCallback(
    (newSearchText: string) => {
      if (currencyList.length === 0) {
        return;
      }
      setSearchText(newSearchText);

      const currencies = currencyList.slice();
      const matchSearch = getMatchingCurrencies(newSearchText, currencies);
      const currencyWithSearch = newSearchText.length > 0 ? matchSearch : currencies;

      // make sure the display currency is always in the list
      if (!currencyWithSearch.find((c) => c.id === displayCurrency)) {
        const currency = currencies.find((c) => c.id === displayCurrency);
        currency && currencyWithSearch.push(currency);
      }

      // sort to make sure selection currency always on top
      currencyWithSearch.sort((a, b) => {
        if (a.id === displayCurrency) {
          return -1;
        }
        if (b.id === displayCurrency) {
          return 1;
        }
        return 0;
      });

      setSearchResult(currencyWithSearch);
    },
    [currencyList, displayCurrency],
  );

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator />
      </View>
    );
  }

  if (currencyList.length === 0) {
    return <Text>{LL.DisplayCurrencyScreen.errorLoading()}</Text>;
  }

  const handleCurrencyChange = async (currencyId: string) => {
    if (loading) return;
    Keyboard.dismiss();
    try {
      await setDisplayCurrency(currencyId);
      setNewCurrency(currencyId);
    } catch {
      toastShow({ message: LL.errors.generic(), LL });
    }
  };

  return (
    <Screen preset="scroll" keyboardShouldPersistTaps="handled">
      <SearchBar
        {...labelledTestProps(LL.common.search())}
        placeholder={LL.common.search()}
        value={searchText}
        onChangeText={updateMatchingCurrency}
        platform="default"
        round
        showLoading={false}
        containerStyle={styles.searchBarContainer}
        inputContainerStyle={styles.searchBarInputContainerStyle}
        inputStyle={styles.searchBarText}
        rightIconContainerStyle={styles.searchBarRightIconStyle}
        searchIcon={<BlinkIcon name="magnifying-glass" size={24} />}
        clearIcon={
          <TouchableOpacity onPress={reset} accessibilityLabel={LL.Accessibility.clear()}>
            <BlinkIcon name="close" size={24} />
          </TouchableOpacity>
        }
      />
      <MenuSelect value={newCurrency || displayCurrency || ''} onChange={handleCurrencyChange}>
        {matchingCurrencies.map((currency) => (
          <MenuSelectItem key={currency.id} value={currency.id}>
            {/* biome-ignore lint/correctness/noReactNativeRawText: MenuSelect renders item children inside ListItem.Title, a Text; wrapping in another Text would nest it and change the rendered tree */}
            {`${currency.id} - ${currency.name} ${currency.flag ? `- ${currency.flag}` : ''}`}
          </MenuSelectItem>
        ))}
      </MenuSelect>
    </Screen>
  );
};

export const wordMatchesCurrency = (
  searchWord: string,
  currency: DisplayCurrencyEntry,
): boolean => {
  const matchForName = currency.name.toLowerCase().includes(searchWord.toLowerCase());
  const matchForId = currency.id.toLowerCase().includes(searchWord.toLowerCase());

  return matchForName || matchForId;
};

export const getMatchingCurrencies = (searchText: string, currencies: DisplayCurrencyEntry[]) => {
  const searchWordArray = searchText.split(' ').filter((text) => text.trim().length > 0);

  return currencies.filter((currency) =>
    searchWordArray.some((word) => wordMatchesCurrency(word, currency)),
  );
};

const useStyles = makeStyles(({ colors }) => ({
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  searchBarContainer: {
    backgroundColor: colors.backgroundDefault,
    borderBottomWidth: 0,
    borderTopWidth: 0,
    marginHorizontal: 26,
    marginVertical: 8,
    paddingTop: 8,
  },

  searchBarInputContainerStyle: {
    backgroundColor: colors.surfaceInteractive,
  },

  searchBarRightIconStyle: {
    padding: 8,
  },

  searchBarText: {
    color: colors.textOnBackground,
    textDecorationLine: 'none',
  },
}));
