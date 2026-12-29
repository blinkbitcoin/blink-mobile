import type { FixtureParams } from '@blinkbitcoin/story-contract/dsl';

/*
 * `dev-switch`: a developer switch the scenario needs, such as the non-custodial rollout
 * flag. Nothing changes on the backend: the switches live on the app's developer screen
 * (debug builds only), which the fixture's flow (dev-switch.yaml) opens and sets. The fixture
 * answers what that flow taps: the flag's row and the button for the state asked for.
 */

type SwitchSpec = { readonly flag: string; readonly choices: Readonly<Record<string, string>> };

const BOOL_CHOICES: Readonly<Record<string, string>> = { true: 'On', false: 'Off' };
const BTCMAP_CHOICES: Readonly<Record<string, string>> = {
  true: 'On',
  false: 'Off',
  nearby: 'On',
};
const OUTAGE_CHOICES: Readonly<Record<string, string>> = { true: 'Refused', false: 'Up' };
const CIRCLES_CHOICES: Readonly<Record<string, string>> = {
  off: 'Off',
  active: 'Active',
  quiet: 'Quiet',
};
const SEND_FAULT_CHOICES: Readonly<Record<string, string>> = {
  off: 'Off',
  drop: 'Drop the answer',
  fail: 'Fail before sending',
  history: 'Fail the history lookups',
  'drop-unseen': 'Drop the answer, history empty',
};

/** The switches a step can name, by the row the developer screen shows for each. */
const SWITCHES: Readonly<Record<string, SwitchSpec>> = {
  'non-custodial': { flag: 'nonCustodialEnabled', choices: BOOL_CHOICES },
  'stable-balance': { flag: 'stableBalanceEnabled', choices: BOOL_CHOICES },
  'region-gate': { flag: 'restrictedRegion', choices: BOOL_CHOICES },
  'sanctioned-region': { flag: 'Sanctioned region', choices: BOOL_CHOICES },
  'graphql-outage': { flag: 'GraphQL API', choices: OUTAGE_CHOICES },
  'lnurl-outage': { flag: 'LNURL server', choices: OUTAGE_CHOICES },
  'send-fault': { flag: 'Break custodial sends (staging)', choices: SEND_FAULT_CHOICES },
  'btcmap-fixture': { flag: 'BTC Map fixture', choices: BTCMAP_CHOICES },
  'circles-fixture': { flag: 'Circles fixture', choices: CIRCLES_CHOICES },
};

export type DevSwitchResult = {
  readonly flag: string;
  readonly choice: string;
  readonly nearby?: string;
  readonly scenario?: string;
};

export const devSwitchFixture = async ({ name, on }: FixtureParams): Promise<DevSwitchResult> => {
  if (name === 'dev-scenario') {
    if (!on) throw new Error('dev-switch: dev-scenario requires a scenario key');
    return { flag: 'Apply dev scenario', choice: 'Apply dev scenario', scenario: on };
  }
  const spec = name === undefined ? undefined : SWITCHES[name];
  if (spec === undefined)
    throw new Error(
      `dev-switch: no switch "${String(name)}" (${Object.keys(SWITCHES).join(', ')})`,
    );
  const choice = on === undefined ? undefined : spec.choices[on];
  if (choice === undefined)
    throw new Error(`dev-switch: on must be true or false, not "${String(on)}"`);
  return on === 'nearby'
    ? { flag: spec.flag, choice, nearby: 'true' }
    : { flag: spec.flag, choice };
};
