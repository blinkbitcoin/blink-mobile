import type { ApolloClient } from '@apollo/client';
import { BTCMAP_FIXTURE_MODES, setBtcMapFixtureMode } from './btcmap-fixture';
import { CIRCLES_FIXTURE_MODES, setCirclesFixtureMode } from './circles-fixture';
import { setDevScenario } from './dev-scenario';
import { FLAG_OVERRIDES, setFeatureFlagOverride } from './feature-flag-overrides';
import { SANCTIONED_REGION_MODES, setSanctionedRegionMode } from './sanctioned-region-override';
import { SEND_FAULT_MODES, setSendFaultMode } from './send-fault-injection';
import { OUTAGE_MODES, setSimulatedOutage } from './simulated-outage';

/**
 * The developer screen's switches, set by a link: `blink://dev-switch?scenario=card:active`,
 * `blink://dev-switch?graphql=refused&restrictedRegion=on`. E2E stories use it in the
 * running app instead of finding the switch on that screen, which took them most of a
 * minute (user-stories/adapter/fixtures/dev-switch.yaml).
 *
 * Hard-gated to `__DEV__`: to a release build it is any unknown link.
 */
const DEV_SWITCH_HOST = 'dev-switch';

type Switch = (value: string, client: ApolloClient) => void;

const refetch = (client: ApolloClient, include: string[]): void => {
  client.refetchQueries({ include }).catch(() => {});
};

const oneOf =
  <Mode extends string>(modes: readonly Mode[], set: (mode: Mode, client: ApolloClient) => void) =>
  (name: string): Switch =>
  (value, client) => {
    const mode = modes.find((candidate) => candidate === value);
    if (mode === undefined)
      throw new Error(`dev-switch: ${name} cannot be "${value}" (${modes.join(', ')})`);
    set(mode, client);
  };

const SWITCHES: ReadonlyMap<string, (name: string) => Switch> = new Map([
  [
    'scenario',
    () => (value: string, client: ApolloClient) => {
      setDevScenario(value || null);
      refetch(client, ['homeAuthed', 'Bulletins']);
    },
  ],
  [
    'nonCustodialEnabled',
    oneOf(FLAG_OVERRIDES, (mode) => setFeatureFlagOverride({ nonCustodialEnabled: mode })),
  ],
  [
    'stableBalanceEnabled',
    oneOf(FLAG_OVERRIDES, (mode) => setFeatureFlagOverride({ stableBalanceEnabled: mode })),
  ],
  [
    'restrictedRegion',
    oneOf(FLAG_OVERRIDES, (mode) => setFeatureFlagOverride({ restrictedRegion: mode })),
  ],
  [
    'iosPasswordManagerEnabled',
    oneOf(FLAG_OVERRIDES, (mode) => setFeatureFlagOverride({ iosPasswordManagerEnabled: mode })),
  ],
  ['graphql', oneOf(OUTAGE_MODES, (mode) => setSimulatedOutage({ graphql: mode }))],
  ['lnurlServer', oneOf(OUTAGE_MODES, (mode) => setSimulatedOutage({ lnurlServer: mode }))],
  ['sendFault', oneOf(SEND_FAULT_MODES, setSendFaultMode)],
  ['btcMapFixture', oneOf(BTCMAP_FIXTURE_MODES, setBtcMapFixtureMode)],
  ['sanctionedRegion', oneOf(SANCTIONED_REGION_MODES, setSanctionedRegionMode)],
  [
    'circlesFixture',
    oneOf(CIRCLES_FIXTURE_MODES, (mode, client) => {
      setCirclesFixtureMode(mode);
      refetch(client, ['Circles']);
    }),
  ],
]);

const parseDevSwitch = (url: string): [string, string][] | null => {
  try {
    const { protocol, hostname, searchParams } = new URL(url);
    if (protocol !== 'blink:' || hostname !== DEV_SWITCH_HOST) return null;
    return [...searchParams.entries()];
  } catch {
    return null;
  }
};

/**
 * Sets the switches a dev-switch link names and answers true; false for any other link. An
 * unknown switch or value throws: a test must not go on without the state it asked for.
 */
export const applyDevSwitchLink = (url: string, client: ApolloClient): boolean => {
  if (!__DEV__) return false;
  const params = parseDevSwitch(url);
  if (!params) return false;
  if (params.length === 0) throw new Error('dev-switch: the link names no switch');
  for (const [name, value] of params) {
    const create = SWITCHES.get(name);
    if (!create)
      throw new Error(`dev-switch: no switch "${name}" (${[...SWITCHES.keys()].join(', ')})`);
    create(name)(value, client);
  }
  return true;
};
