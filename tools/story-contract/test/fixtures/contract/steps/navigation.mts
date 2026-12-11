import { a11y, Given, runFixture, step, tap, text } from '../../../../src/dsl/index.mts';

const openHome = () => [tap(a11y('Home'))];
const SCREENS: Readonly<Record<string, readonly string[]>> = {
  'Security and Privacy': ['Settings', 'Security and Privacy'],
};

export default [
  step('I open Home', openHome),
  step('I open Settings', () => [...openHome(), tap(a11y('Settings'))]),
  Given('I am logged in to a custodial account at Level {int}', (level) => [
    runFixture('account', { level }),
  ]),
  Given('I am on {string} with {string} off', (screen) => {
    const route = SCREENS[screen];
    return route === undefined ? null : [...openHome(), ...route.map((label) => tap(text(label)))];
  }),
];
