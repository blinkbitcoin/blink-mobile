import { PREFIX_LINKING } from '@app/config';
import { DEEP_LINK_SCREENS, getDeepLinkState } from '@app/navigation/deep-link-screens';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import {
  CommonActions,
  createNavigationContainerRef,
  type LinkingOptions,
  NavigationContainer,
} from '@react-navigation/native';
import {
  createNativeStackNavigator,
  type NativeStackScreenProps,
} from '@react-navigation/native-stack';
import { act, render, screen } from '@testing-library/react-native';
import React from 'react';
import { Text } from 'react-native';

/**
 * The app's links through React Navigation itself: its prefixes take the path out of the
 * URL, and the app's deep-link state turns it into the route a link opens.
 * blink-wip#2271: a bulletin opens `blink://card/add-funds`, a push `blink:/card/add-funds`.
 */

const Stack = createNativeStackNavigator<RootStackParamList>();

type ProbeProps = NativeStackScreenProps<RootStackParamList, keyof RootStackParamList>;

const RouteProbe = ({ route }: ProbeProps) => (
  <Text>{`${route.name} ${JSON.stringify(route.params ?? {})}`}</Text>
);

const renderApp = async (initialUrl: string | null) => {
  let deliver: (url: string) => void = () => {};
  const linking: LinkingOptions<RootStackParamList> = {
    prefixes: PREFIX_LINKING,
    config: { screens: DEEP_LINK_SCREENS },
    getStateFromPath: getDeepLinkState,
    getInitialURL: () => initialUrl,
    subscribe: (listener) => {
      deliver = listener;
      return () => {};
    },
  };
  const navigationRef = createNavigationContainerRef<RootStackParamList>();
  await render(
    <NavigationContainer linking={linking} ref={navigationRef}>
      <Stack.Navigator initialRouteName="Primary">
        <Stack.Screen name="Primary" component={RouteProbe} />
        <Stack.Screen name="conversionDetails" component={RouteProbe} />
        <Stack.Screen name="conversionConfirmation" component={RouteProbe} />
        <Stack.Screen name="cardSettingsScreen" component={RouteProbe} />
      </Stack.Navigator>
    </NavigationContainer>,
  );
  const rootRoutes = () => navigationRef.getRootState()?.routes ?? [];
  const routes = () =>
    rootRoutes().map(({ name, params }) => `${name} ${JSON.stringify(params ?? {})}`);
  const keys = () => rootRoutes().map(({ key }) => key);
  /** As a screen navigates: to a route by name, with its params. */
  const navigate = (name: keyof RootStackParamList, params?: object) =>
    act(() => navigationRef.dispatch(CommonActions.navigate({ name, params })));
  return { receive: (url: string) => act(() => deliver(url)), routes, keys, navigate };
};

const TRANSFER_INTO_CARD = 'conversionDetails {"destination":"CARD"}';

describe('deep links through React Navigation', () => {
  it("opens the Transfer into the Card Balance from a bulletin's link on a cold start", async () => {
    await renderApp('blink://card/add-funds');

    expect(await screen.findByText(TRANSFER_INTO_CARD)).toBeTruthy();
  });

  it("opens the Transfer into the Card Balance from a push's link while the app is open", async () => {
    const { receive } = await renderApp(null);
    await screen.findByText('Primary {}');

    await receive('blink:/card/add-funds');

    expect(await screen.findByText(TRANSFER_INTO_CARD)).toBeTruthy();
  });

  /** A Transfer between the wallets is open: the screen takes the Card Balance as its
   *  destination, and its form starts over for it. */
  it('turns a Transfer on screen into one into the Card Balance', async () => {
    const { receive, routes } = await renderApp('blink://convert');
    await screen.findByText('conversionDetails {}');

    await receive('blink:/card/add-funds');

    expect(await screen.findByText(TRANSFER_INTO_CARD)).toBeTruthy();
    expect(routes().slice(-1)).toEqual([TRANSFER_INTO_CARD]);
  });

  /** Add funds, its confirmation, then another alert's Add funds: a fresh Transfer on
   *  top, never the first one's form brought back over its confirmation. */
  it('opens a fresh Transfer for another Add funds over the confirmation of the first', async () => {
    const { receive, routes, keys, navigate } = await renderApp('blink://card/add-funds');
    await screen.findByText(TRANSFER_INTO_CARD);
    const [firstFormKey] = keys().slice(-1);
    await navigate('conversionConfirmation', {
      fromBalance: 'BTC',
      toBalance: 'CARD',
      moneyAmount: { amount: 1000, currency: 'BTC', currencyCode: 'BTC' },
    });

    await receive('blink:/card/add-funds');

    await screen.findAllByText(TRANSFER_INTO_CARD);
    expect(routes().slice(-3)).toEqual([
      TRANSFER_INTO_CARD,
      expect.stringMatching(/^conversionConfirmation /),
      TRANSFER_INTO_CARD,
    ]);
    expect(keys().slice(-1)).not.toEqual([firstFormKey]);
  });

  /** An ordinary Transfer stays underneath, as under the migration's own Transfer. */
  it('opens a fresh Transfer between the wallets over another screen, never the one below', async () => {
    const { routes, keys, navigate } = await renderApp('blink://convert');
    await screen.findByText('conversionDetails {}');
    const [belowKey] = keys().slice(-1);
    await navigate('cardSettingsScreen');
    await screen.findByText('cardSettingsScreen {}');

    await navigate('conversionDetails');

    expect(routes().slice(-3)).toEqual([
      'conversionDetails {}',
      'cardSettingsScreen {}',
      'conversionDetails {}',
    ]);
    expect(keys().slice(-1)).not.toEqual([belowKey]);
  });

  it('still opens the other card links through the screens', async () => {
    await renderApp('blink://card/settings');

    expect(await screen.findByText('cardSettingsScreen {}')).toBeTruthy();
  });
});
