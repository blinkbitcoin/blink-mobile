// Given states: the account a scenario starts from, seeded by the fixture service (phase 3).
import {
  credentials,
  fixture,
  Given,
  runFixture,
  setDevSwitch,
} from '../../../tools/story-contract/src/dsl/index.mts';
import { openHome } from '../routes.mts';

const custodial = fixture('account', { kind: 'custodial' });
/** A non-custodial wallet runs on the Breez SDK, which needs the build's BREEZ_API_KEY. */
const nonCustodial = { requires: [credentials('breez')] };

const SWITCH_STATES: Readonly<Record<string, boolean>> = { on: true, off: false };

export default [
  Given('I am logged in to a custodial account', () => [], { fixtures: [custodial] }),
  Given('my account is custodial', () => [], { fixtures: [custodial] }),
  Given('I am logged in on Home', openHome, { fixtures: [custodial] }),
  Given('I am logged in to a custodial account at Level {int}', (level) => [
    runFixture('account', { kind: 'custodial', level }),
  ]),
  Given(
    'my active account is non-custodial',
    () => [runFixture('account', { kind: 'non-custodial' })],
    nonCustodial,
  ),
  Given(
    'my active account is non-custodial in Incognito Mode',
    () => [runFixture('account', { kind: 'non-custodial', mode: 'incognito' })],
    nonCustodial,
  ),
  Given('the non-custodial feature flag is {word}', (state) => {
    const on = SWITCH_STATES[state];
    return on === undefined ? null : [setDevSwitch('non-custodial', on)];
  }),
];
