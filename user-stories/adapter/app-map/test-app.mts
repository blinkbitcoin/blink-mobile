// A tiny app, as files by path, for the generator's tests: a root stack over tabs, a stack
// inside a tab, screens behind a barrel, a wrapper and a gate, and controls of each kind.
import en from './test-app-strings.mts';

export const NAVIGATION_SOURCE = `
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { HomeScreen, SettingsScreen } from '@app/screens';
import { SecurityScreen } from '@app/screens/security';
import PeopleScreen from '../screens/people';
import * as Cards from '@app/screens/cards';
import type { Props } from '@app/types';
import { Gate } from '@app/components/gate';
import { Missing } from '@app/screens/missing';
import { External } from 'some-package';

const Root = createNativeStackNavigator<Props>();
const Unused = createStackNavigator();
const Tab = createBottomTabNavigator<Props>();
const People = createNativeStackNavigator();
const notANavigator = makeSomething();
const fromMember = Factory.createThing();
let unset;
const [destructured] = pair;

const withGate = (Screen) => Screen;
const GatedSecurity = withGate(SecurityScreen);
const WrappedSettings = () => (
  <Gate>
    <Icons.Star />
    <SettingsScreen />
  </Gate>
);
const Nothing = () => null;
const Unknown = withGate(NotDefined, 'flag');
const Deep1 = withGate(Deep2);
const Deep2 = withGate(Deep3);
const Deep3 = withGate(Deep4);
const Deep4 = withGate(Deep5);
const Deep5 = withGate(Deep6);
const Deep6 = withGate(Deep7);
const Deep7 = withGate(Deep8);
const Deep8 = withGate(Deep9);
const Deep9 = withGate(HomeScreen);

function PeopleStack() {
  return (
    <People.Navigator>
      <People.Screen name="peopleHome" component={PeopleScreen} options={{ headerShown: false, title: LL.People.title() }} />
      <People.Screen name="contact" component={External} options={() => ({ title: '' })} />
    </People.Navigator>
  );
}

export const Tabs = () => (
  <Tab.Navigator initialRouteName="Home">
    <Tab.Screen name="Home" component={HomeScreen} options={{ headerShown: false, title: LL.Home.title(), tabBarAccessibilityLabel: LL.Home.title() }} />
    <Tab.Screen name="PeopleTab" component={PeopleStack} options={{ headerShown: false, tabBarAccessibilityLabel: LL.People.title() }} />
  </Tab.Navigator>
);

export const RootStack = () => (
  <Root.Navigator initialRouteName={START}>
    <Root.Screen name="Primary" component={Tabs} options={{ headerShown: false }} />
    <Root.Screen name="settings" component={WrappedSettings} options={() => ({ title: LL.Settings.title() })} />
    <Root.Screen name="security" component={GatedSecurity} options={() => { const x = 1; return { title: LL.Security.title() }; }} />
    <Root.Screen name="login" component={Cards.Login} options={({ route }) => ({ title: route.params.title ?? (route.params.create ? LL.Login.create() : LL.Login.title()) })} />
    <Root.Screen name="card" component={Cards.Card} options={cardOptions} />
    <Root.Screen name="limits" component={Missing} options={function () { doSomething(); }} />
    <Root.Screen name="pending" component={Unknown} />
    <Root.Screen name="deep" component={Deep1} options={{ headerShown: true, title: LL.Deep.title({ n: 1 }) }} />
    <Root.Screen name="nothing" component={Nothing} options={{ ...shared, 'quoted': 1 }} />
    <Root.Screen name={dynamic} component={HomeScreen} />
    <Root.Screen component={HomeScreen} />
    <Other.Screen name="other" component={HomeScreen} />
    <Root.Screen name="inline" component={() => null} />
    <Root.Navigator />
  </Root.Navigator>
);

export default function () {}
export { Tabs as MainTabs };
`;

export const FILES: Readonly<Record<string, string>> = {
  'app/navigation/root-navigator.tsx': NAVIGATION_SOURCE,
  'app/screens/index.ts': `
export { HomeScreen } from './home';
export * from './nowhere';
export * from './settings';
export { default as Unused } from 'some-package';
export { default as 'quoted name' } from 'some-package';
`,
  'app/screens/home/index.tsx': `
import React from 'react';
import { Balance } from '@app/components/balance';
import Shared from '@app/components/shared';
import * as GateModule from '@app/components/gate';
import { Far } from '@app/chain/a0';
import { Nope } from '@app/screens';
import { Outside } from '../../../outside/thing';
import type { Hidden } from '@app/components/hidden';
import { type Typed, Header } from '@app/components/header';
export const HomeScreen = () => {
  const buttons = [
    { title: LL.Home.send(), target: 'send', icon: 'send' },
    { title: LL.Home.receive(), icon: 'receive' },
    { title: someText, target: 'receive' },
    { label: LL.Home.send(), target: 'send' },
  ];
  return (
    <>
      <Header />
      <Balance />
      <IconButton accessibilityLabel={LL.Settings.title()} onPress={() => navigation.navigate('settings')} />
      <Pressable onPress={() => navigation.navigate('pending')} />
      <Button title={LL.Home.history()} onPress={goToHistory} />
      <Button title={LL.Home.many()} onPress={() => (x ? navigate('settings') : navigate('security'))} />
      <Button title={LL.Home.dynamic(name)} onPress={() => navigate('settings')} />
      <Button title="literal" onPress={() => navigate('settings')} />
      <Button title={LL.Home.method()} onPress={() => router.push('settings')} />
      <Button title={LL.Home.computed()} onPress={() => navigation['navigate']('settings')} />
      <Button title={LL.Home.unnamed()} onPress={() => navigate(routeName)} />
      <Button {...spread} />
      <Button disabled />
    </>
  );
};
`,
  'app/screens/settings/index.ts': `export * from './settings-screen';`,
  'app/screens/settings/settings-screen.tsx': `
import { SecurityRow } from './rows/security-row';
import { SelfRow } from './rows/self-row';
import { Shared } from '@app/components/shared';
export const SettingsScreen = () => <><SecurityRow /><Shared /></>;
`,
  'app/screens/settings/rows/self-row.tsx': `
export const SelfRow = () => <Row title={LL.Settings.title()} onPress={() => navigate('settings')} />;
`,
  'app/screens/settings/rows/security-row.tsx': `
export const SecurityRow = () => {
  const open = async () => {
    await check();
    navigate('security', { from: 'settings' });
  };
  const [first] = handlers;
  return <Row title={LL.Settings.security()} action={open} />;
};
`,
  'app/screens/security/index.tsx': `
import { Shared } from '@app/components/shared';
export function SecurityScreen() { return <Shared />; }
`,
  'app/screens/people/index.tsx': `
import { Shared } from '../../components/shared';
export default function PeopleScreen() {
  return <Row title={LL.People.all()} onPress={() => CommonActions.navigate('card')} />;
}
`,
  'app/screens/cards/index.ts': `export const Login = () => null; export const Card = () => null;`,
  'app/components/balance/index.tsx': `
export const Balance = () => <Pill accessibilityLabel={LL.Home.balance()} onPress={() => navigation.navigate('limits')} />;
`,
  'app/components/header/index.tsx': `export const Header = () => null; export type Typed = string;`,
  'app/components/hidden/index.ts': `export type Hidden = string;`,
  'app/components/shared/index.tsx': `
export const Shared = () => <Row title={LL.Shared.title()} onPress={() => navigate('card')} />;
`,
  'app/components/gate/index.tsx': `export const Gate = ({ children }) => children;`,
  'app/screens/home/index.spec.tsx': `navigate('settings')`,
  'outside/thing.ts': `export const Outside = 1;`,
  ...Object.fromEntries(
    Array.from({ length: 10 }, (_, index) => [
      `app/chain/a${index}.ts`,
      `export * from './a${index + 1}';`,
    ]),
  ),
  'user-stories/adapter/app-map.overrides.json': JSON.stringify({
    requires: [{ routes: '^card', requires: ['backend:card'] }],
    screens: {
      Home: { landmarks: [{ text: 'Home.send' }] },
      card: {
        titles: ['card screen'],
        reach: { from: 'Home', via: [{ tap: { text: 'Home.card' } }] },
        namespaces: ['custodial'],
      },
      pending: { reach: null, startsIn: ['logged-out'] },
      deep: { reach: { from: null, via: [{ tap: { text: 'Home.title' } }] } },
      contact: { reach: { from: 'deep', via: [] } },
      limits: { reach: { from: 'nothing', via: [] } },
      settings: { namespaces: ['custodial', 'non-custodial'], startsIn: ['logged-out'] },
    },
  }),
};

/** Reads the tiny app's files; anything else is missing. */
export const readTestApp = (file: string): string | null => FILES[file] ?? null;

/** The tiny app's string for a key; fails on one it does not have. */
export const testString = (key: string): string => {
  const value = key
    .split('.')
    .reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], en);
  if (typeof value !== 'string') throw new Error(`no string at ${key}`);
  return value;
};
