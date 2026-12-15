// Given states: the account a scenario starts from, seeded by the fixture service (phase 3).
import {
  credentials,
  fixture,
  Given,
  runFixture,
  setDevSwitch,
} from '../../../tools/story-contract/src/dsl/index.mts';

const custodial = fixture('account', { kind: 'custodial' });
/**
 * Logged in, in whichever kind of account the variant starts in: a step that does not say
 * custodial joins the variant's account instead of asking for another.
 */
export const loggedIn = fixture('account', {});
/** A trial account (Level 0) is created by the fixture service via /auth/create/device-account. */
export const trialAccount = { fixtures: [fixture('account', { kind: 'custodial', level: '0' })] };

/** A non-custodial wallet runs on the Breez SDK, which needs the build's BREEZ_API_KEY. */
const nonCustodial = { requires: [credentials('breez')] };

const SWITCH_STATES: Readonly<Record<string, boolean>> = { on: true, off: false };

export default [
  Given('I am logged in to a custodial account', () => [], { fixtures: [custodial] }),
  // No account on the device.
  Given('I am not logged in', () => [], { fixtures: [fixture('account', { kind: 'logged-out' })] }),
  Given('my account is custodial', () => [], { fixtures: [custodial] }),
  Given('I am logged in on Home', ({ navigateTo }) => navigateTo('Home'), {
    fixtures: [loggedIn],
  }),
  Given('I am logged in to a custodial account at Level {int}', (level) => [
    runFixture('account', { kind: 'custodial', level }),
  ]),
  Given('I am logged in to a custodial account at Level 0', () => [], {
    ...trialAccount,
    priority: 1,
  }),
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
