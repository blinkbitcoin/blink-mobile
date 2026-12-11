// How to reach Blink's screens from anywhere, as IR actions. Steps compose these instead of
// spelling out navigation.
import { type Action, a11y, tap, text } from '../../tools/story-contract/src/dsl/index.mts';
import { appString } from './app-strings.mts';

/** The Home tab, by its accessibility label. */
export const openHome = (): Action[] => [tap(a11y(appString('HomeScreen.title')))];

/** The settings icon in Home's header, by its accessibility label. */
export const openSettings = (): Action[] => [
  ...openHome(),
  tap(a11y(appString('SettingsScreen.title'))),
];

/** One of Home's action buttons (Send, Receive, Scan), by its text. */
const homeButton = (key: string) => (): Action[] => [
  ...openHome(),
  tap(text(appString(`HomeScreen.${key}`))),
];

export const openSend = homeButton('send');
export const openReceive = homeButton('receive');
export const openScanner = homeButton('scan');

/** A row of the Settings screen, by its text. */
const settingsRow = (path: string) => (): Action[] => [
  ...openSettings(),
  tap(text(appString(path))),
];

/** The screens a story can name in `I am on "…"`, by the title it quotes. */
const SCREENS: Readonly<Record<string, () => Action[]>> = {
  [appString('HomeScreen.title')]: openHome,
  [appString('SettingsScreen.title')]: openSettings,
  [appString('SecurityScreen.title')]: settingsRow('SecurityScreen.title'),
};

/** The route to a screen by its title, or null when the library knows no route to it. */
export const routeTo = (screen: string): Action[] | null => SCREENS[screen]?.() ?? null;
