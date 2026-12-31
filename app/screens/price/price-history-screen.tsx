import { gql } from '@apollo/client';
import { BlinkPrimaryButton } from '@app/components/atomic/blink-primary-button';
import { useRemoteConfig } from '@app/config/feature-flags-context';
import { usePriceHistoryScreenQuery } from '@app/graphql/generated';
import { useLevel } from '@app/graphql/level-context';
import { useAppConfig } from '@app/hooks/use-app-config';
import { useI18nContext } from '@app/i18n/i18n-react';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import { isIos } from '@app/utils/helper';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { makeStyles } from '@rn-vui/themed';
import type * as React from 'react';

import { PriceHistory } from '../../components/price-history';
import { Screen } from '../../components/screen';

const useStyles = makeStyles((_theme) => ({
  screen: { flex: 1 },
  button: { margin: 20 },
}));

gql`
  query priceHistoryScreen {
    me {
      id
      defaultAccount {
        id
      }
    }
  }
`;

export const PriceHistoryScreen: React.FC = () => {
  const { navigate } = useNavigation<NativeStackNavigationProp<RootStackParamList, 'Primary'>>();
  const { LL } = useI18nContext();
  const {
    appConfig: {
      blinkInstance: { fiatUrl },
    },
  } = useAppConfig();

  // Off while Buy and sell is unavailable (blinkbitcoin/blink-wip#2511)
  const { buyAndSellEnabled } = useRemoteConfig();
  const { isAtLeastLevelTwo } = useLevel();
  const showBuyAndSell = buyAndSellEnabled && (isAtLeastLevelTwo || !isIos);

  // The account ID only feeds the Buy and sell link
  const { data } = usePriceHistoryScreenQuery({ skip: !showBuyAndSell });
  const accountId = data?.me?.defaultAccount?.id;
  const urlWebView = accountId
    ? `${fiatUrl}?accountId=${encodeURIComponent(accountId)}`
    : undefined;

  const styles = useStyles();

  return (
    <Screen preset="scroll" style={styles.screen}>
      <PriceHistory />
      {showBuyAndSell && (
        <BlinkPrimaryButton
          title={LL.PriceHistoryScreen.buyAndSell()}
          disabled={!urlWebView}
          onPress={() => {
            if (!urlWebView) return;
            navigate('webView', {
              url: urlWebView,
              initialTitle: LL.PriceHistoryScreen.buyAndSell(),
            });
          }}
          containerStyle={styles.button}
        />
      )}
    </Screen>
  );
};
