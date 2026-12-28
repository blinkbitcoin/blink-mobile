import type { FixtureParams } from '@blinkbitcoin/story-contract/dsl';

/*
 * `dev-switch`: a developer switch of the app, as the link that sets it
 * (app/config/dev-switch-link.ts), which dev-switch.yaml opens. The switches and values on
 * the right are the app's.
 */

type SwitchSpec = { readonly param: string; readonly values: Readonly<Record<string, string>> };

const ON_OFF: Readonly<Record<string, string>> = { true: 'on', false: 'off' };
const OUTAGE: Readonly<Record<string, string>> = { true: 'refused', false: 'off' };

const SWITCHES: Readonly<Record<string, SwitchSpec>> = {
  'non-custodial': { param: 'nonCustodialEnabled', values: ON_OFF },
  'stable-balance': { param: 'stableBalanceEnabled', values: ON_OFF },
  'region-gate': { param: 'restrictedRegion', values: ON_OFF },
  'ios-password-manager': { param: 'iosPasswordManagerEnabled', values: ON_OFF },
  'sanctioned-region': { param: 'sanctionedRegion', values: ON_OFF },
  'graphql-outage': { param: 'graphql', values: OUTAGE },
  'lnurl-outage': { param: 'lnurlServer', values: OUTAGE },
  'send-fault': {
    param: 'sendFault',
    values: {
      off: 'off',
      drop: 'dropAnswer',
      fail: 'failBeforeSend',
      history: 'historyDown',
    },
  },
  'btcmap-fixture': { param: 'btcMapFixture', values: { ...ON_OFF, nearby: 'on' } },
  'circles-fixture': {
    param: 'circlesFixture',
    values: { off: 'off', active: 'active', quiet: 'quiet' },
  },
};

export type DevSwitchResult = {
  readonly link: string;
  /** 'true' when dev-switch.yaml should also put the device near the map's merchants. */
  readonly nearby?: string;
};

const linkOf = (param: string, value: string): string =>
  `blink://dev-switch?${param}=${encodeURIComponent(value)}`;

export const devSwitchFixture = async ({ name, on }: FixtureParams): Promise<DevSwitchResult> => {
  if (name === 'dev-scenario') {
    if (!on) throw new Error('dev-switch: dev-scenario requires a scenario key');
    return { link: linkOf('scenario', on) };
  }
  const spec = name === undefined ? undefined : SWITCHES[name];
  if (spec === undefined)
    throw new Error(
      `dev-switch: no switch "${String(name)}" (${Object.keys(SWITCHES).join(', ')})`,
    );
  const value = on === undefined ? undefined : spec.values[on];
  if (value === undefined)
    throw new Error(`dev-switch: on must be true or false, not "${String(on)}"`);
  const link = linkOf(spec.param, value);
  return on === 'nearby' ? { link, nearby: 'true' } : { link };
};
