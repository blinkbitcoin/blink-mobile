import type { FixtureParams } from '../../../tools/story-contract/src/dsl/index.mts';

/*
 * `dev-switch`: a developer switch the scenario needs, such as the non-custodial rollout
 * flag. Nothing changes on the backend: the switches live on the app's developer screen
 * (debug builds only), which the fixture's flow (dev-switch.yaml) opens and sets. The fixture
 * answers what that flow taps: the flag's row and the button for the state asked for.
 */

/** The switches a step can name, by the row the developer screen shows for each. */
const FLAGS: Readonly<Record<string, string>> = {
  'non-custodial': 'nonCustodialEnabled',
  'stable-balance': 'stableBalanceEnabled',
  'region-gate': 'restrictedRegion',
};

/** The developer screen's buttons: On and Off force the flag; Remote hands it back. */
const CHOICES: Readonly<Record<string, string>> = { true: 'On', false: 'Off' };

export type DevSwitchResult = { readonly flag: string; readonly choice: string };

export const devSwitchFixture = async ({ name, on }: FixtureParams): Promise<DevSwitchResult> => {
  const flag = name === undefined ? undefined : FLAGS[name];
  if (flag === undefined)
    throw new Error(`dev-switch: no switch "${String(name)}" (${Object.keys(FLAGS).join(', ')})`);
  const choice = on === undefined ? undefined : CHOICES[on];
  if (choice === undefined)
    throw new Error(`dev-switch: on must be true or false, not "${String(on)}"`);
  return { flag, choice };
};
