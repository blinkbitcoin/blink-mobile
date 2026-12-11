import { Given, runFixture, step } from '../../../../src/dsl/index.mts';

export default [
  step('I open Home', ({ navigateTo }) => navigateTo('Home')),
  step('I open Settings', ({ navigateTo }) => navigateTo('Settings')),
  Given('I am logged in to a custodial account at Level {int}', (level) => [
    runFixture('account', { level }),
  ]),
  Given('I am on {string} with {string} off', (screen, _label, { navigateTo }) =>
    navigateTo(screen),
  ),
  Given('I am on the {word} screen', (screen, { navigateTo }) => navigateTo(screen)),
];
