import { useDevScenario } from '@app/config/dev-scenario';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import { StackActions, useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useEffect, useState } from 'react';

import { PaymentRequestState, type PaymentRequestStateType } from '../payment/index.types';

const AUTO_DISMISS_DELAY = 5000;

type PaidDismissOptions = {
  /** Whether the wait before the payment is done is a conversion, which ends at Home.
   *  A card deposit's wait is blink-card crediting it, after which it shows the badge
   *  and goes back to where it was opened, where the Card Balance is. */
  isConversion?: boolean;
};

/**
 * Leaves the receive screen once its request is paid. A plain receive shows the success
 * badge for a few seconds first. A Dollar receive has already been announced by the time
 * its conversion settles, so it keeps the Converting view and goes straight to Home, where
 * the new balance is.
 *
 * Both exits pop this screen by its own route key, not the top of the stack: the splash
 * can open Details over Receive, and that screen stays open.
 */
export const usePaidDismiss = (
  state: PaymentRequestStateType | undefined,
  { isConversion = true }: PaidDismissOptions = {},
) => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { key: routeKey } = useRoute();
  const devScenario = useDevScenario();
  const [devState, setDevState] = useState<PaymentRequestStateType | undefined>(
    __DEV__ && devScenario === 'receive:converting:settle'
      ? PaymentRequestState.Converting
      : undefined,
  );
  useEffect(() => {
    if (!__DEV__) return;
    if (devScenario === 'receive:converting:settle') {
      const id = setTimeout(() => setDevState(PaymentRequestState.Paid), 300);
      return () => clearTimeout(id);
    }
    return undefined;
  }, [devScenario]);

  const effectiveState = devState ?? state;
  /** Latched once the request is seen converting: Paid after it means the conversion settled. */
  const [converted, setConverted] = useState(false);

  const isPaid = effectiveState === PaymentRequestState.Paid;
  const isConverting = effectiveState === PaymentRequestState.Converting;
  const hasConverted = isConverting && isConversion;
  if (hasConverted && !converted) setConverted(true);
  const paidAfterConversion = isPaid && converted;

  useEffect(() => {
    if (!isPaid) return;

    const popSelf = (count: number) => {
      const { key: target } = navigation.getState();
      navigation.dispatch({ ...StackActions.pop(count), source: routeKey, target });
    };

    if (paidAfterConversion) {
      const { routes } = navigation.getState();
      const index = routes.findIndex((route) => route.key === routeKey);
      const homeIndex = routes
        .slice(0, index)
        .map((route) => route.name)
        .lastIndexOf('Primary');
      // `navigate` would push a second Home over this screen, and Back would bring the
      // paid request back.
      if (homeIndex === -1) navigation.popTo('Primary');
      else popSelf(index - homeIndex);
      return;
    }
    const id = setTimeout(() => popSelf(1), AUTO_DISMISS_DELAY);
    return () => clearTimeout(id);
  }, [isPaid, paidAfterConversion, navigation, routeKey]);

  return {
    completed: isPaid && !paidAfterConversion,
    converting: isConverting || paidAfterConversion,
  };
};
