import type { ApolloClient } from '@apollo/client';
import { isBtcMapFixtureActive, setBtcMapFixtureMode } from './btcmap-fixture';
import { getCirclesFixtureMode, setCirclesFixtureMode } from './circles-fixture';
import { getDevScenario, setDevScenario } from './dev-scenario';
import { applyDevSwitchLink } from './dev-switch-link';
import {
  getFeatureFlagOverrides,
  resetFeatureFlagOverridesForTests,
} from './feature-flag-overrides';
import { isSanctionedRegionActive, setSanctionedRegionMode } from './sanctioned-region-override';
import { getSendFaultMode, resetSendFaultModeForTests } from './send-fault-injection';
import { getSimulatedOutage, resetSimulatedOutageForTests } from './simulated-outage';

const globals = global as unknown as { __DEV__: boolean };
const refetchQueries = jest.fn();
const client = { refetchQueries } as unknown as ApolloClient;
const open = (query: string) => applyDevSwitchLink(`blink://dev-switch?${query}`, client);

describe('dev switch link', () => {
  beforeEach(() => {
    globals.__DEV__ = true;
    refetchQueries.mockReset().mockResolvedValue([]);
    setDevScenario(null);
    setBtcMapFixtureMode('off');
    setCirclesFixtureMode('off');
    setSanctionedRegionMode('off');
    resetFeatureFlagOverridesForTests();
    resetSendFaultModeForTests();
    resetSimulatedOutageForTests();
  });

  afterEach(() => {
    globals.__DEV__ = true;
  });

  it('sets the dev scenario and reads again what the home shows', () => {
    expect(open('scenario=card%3Aactive')).toBe(true);

    expect(getDevScenario()).toBe('card:active');
    expect(refetchQueries).toHaveBeenCalledWith({ include: ['homeAuthed', 'Bulletins'] });
  });

  it('clears the dev scenario with an empty one', () => {
    setDevScenario('card:active');

    open('scenario=');

    expect(getDevScenario()).toBeNull();
  });

  it.each([
    'nonCustodialEnabled',
    'stableBalanceEnabled',
    'restrictedRegion',
    'iosPasswordManagerEnabled',
  ] as const)('overrides the flag %s', (flag) => {
    open(`${flag}=on`);

    expect(getFeatureFlagOverrides()[flag]).toBe('on');
    expect(refetchQueries).not.toHaveBeenCalled();
  });

  it.each(['graphql', 'lnurlServer'] as const)('takes the service %s down', (service) => {
    open(`${service}=refused`);

    expect(getSimulatedOutage()[service]).toBe('refused');
  });

  it('breaks sends, and turns the map and region fixtures on', () => {
    open('sendFault=dropAnswer&btcMapFixture=on&sanctionedRegion=on');

    expect(getSendFaultMode()).toBe('dropAnswer');
    expect(isBtcMapFixtureActive()).toBe(true);
    expect(isSanctionedRegionActive()).toBe(true);
  });

  it('sets the circles fixture and reads the circles again', () => {
    open('circlesFixture=quiet');

    expect(getCirclesFixtureMode()).toBe('quiet');
    expect(refetchQueries).toHaveBeenCalledWith({ include: ['Circles'] });
  });

  it('carries on when a query cannot be read again', async () => {
    refetchQueries.mockRejectedValue(new Error('offline'));

    expect(open('scenario=card%3Aactive')).toBe(true);
    await Promise.resolve();

    expect(getDevScenario()).toBe('card:active');
  });

  it.each([
    ['btcMap=on', 'no switch "btcMap"'],
    ['btcMapFixture=yes', 'btcMapFixture cannot be "yes"'],
    ['toString=on', 'no switch "toString"'],
    ['', 'names no switch'],
  ])('refuses "%s" aloud, so a test cannot run without its switch', (query, message) => {
    expect(() => open(query)).toThrow(message);
  });

  it.each(['blink://home', 'lightning:lnbc1', 'not a url', 'https://dev-switch?scenario=x'])(
    'leaves %s to the app',
    (url) => {
      expect(applyDevSwitchLink(url, client)).toBe(false);
    },
  );

  it('is any unknown link to a release build', () => {
    globals.__DEV__ = false;

    expect(open('scenario=card%3Aactive')).toBe(false);

    globals.__DEV__ = true;
    expect(getDevScenario()).toBeNull();
  });
});
