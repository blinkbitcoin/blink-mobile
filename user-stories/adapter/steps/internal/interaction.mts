// Taps, typing and going back: what a person does on a screen.
import {
  a11y,
  back,
  expectVisible,
  Given,
  hideKeyboard,
  runFixture,
  scroll,
  step,
  tap,
  text,
  type,
  When,
} from '@blinkbitcoin/story-contract/dsl';
import { appString } from '../../app-strings.mts';
import { buttonName } from './buttons.mts';

const tapText = (label: string) => [tap(text(label))];
const typeThenTap = (value: string, label: string) => [type(value), tap(text(label))];

export default [
  step('I tap {string}', tapText),
  step('I press {string}', tapText),
  step('I choose {string}', tapText),
  step('they tap {string}', tapText),
  step('the user taps {string}', tapText),
  step('I tap {string} and {string}', (first, second) => [tap(text(first)), tap(text(second))]),
  step('I type {string}', (value) => [type(value)]),
  step('I enter {string}', (value) => [type(value)]),
  step('I type {string} and press {string}', typeThenTap),
  step('I type {string} and tap {string}', typeThenTap),
  When('I type a name that already belongs to someone and tap {string}', (label) => [
    runFixture('user', { username: 'maria' }),
    type('maria'),
    hideKeyboard(),
    tap(label === 'Set Lightning address' ? a11y(buttonName(label)) : text(label)),
  ]),
  Given('I type {string} in the phone field', (value, { navigateTo }) => {
    const send = navigateTo('Send');
    if (send === null) return null;
    return [...send, type(value, a11y(appString('common.phoneNumber'))), hideKeyboard()];
  }),
  Given('the "Set Lightning address" modal is open', ({ navigateTo }) => {
    const settings = navigateTo('Settings');
    if (settings === null) return null;
    return [
      ...settings,
      tap(text(appString('SettingsScreen.createAddress'))),
      expectVisible(text(appString('SetAddressModal.setLightningAddress'))),
      tap(text('SatoshiNakamoto')),
    ];
  }),
  Given('the "Share your wallet logs" modal is open', ({ navigateTo }) => {
    const settings = navigateTo('Settings');
    if (settings === null) return null;
    const download = text(appString('support.downloadLogs'));
    return [
      ...settings,
      scroll(download),
      tap(download),
      expectVisible(text(appString('support.exportLogsTitle'))),
    ];
  }),
  step('I press back', () => [back()]),
];
