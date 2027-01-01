import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { devSwitchFixture } from './dev-switch.mts';

describe('dev-switch fixture', () => {
  it('answers the link that sets the switch in the running app', async () => {
    const links: [string, string, string][] = [
      ['non-custodial', 'true', 'nonCustodialEnabled=on'],
      ['stable-balance', 'false', 'stableBalanceEnabled=off'],
      ['region-gate', 'true', 'restrictedRegion=on'],
      ['ios-password-manager', 'true', 'iosPasswordManagerEnabled=on'],
      ['sanctioned-region', 'true', 'sanctionedRegion=on'],
      ['graphql-outage', 'true', 'graphql=refused'],
      ['lnurl-outage', 'false', 'lnurlServer=off'],
      ['send-fault', 'drop', 'sendFault=dropAnswer'],
      ['send-fault', 'fail', 'sendFault=failBeforeSend'],
      ['send-fault', 'history', 'sendFault=historyDown'],
      ['send-fault', 'off', 'sendFault=off'],
      ['btcmap-fixture', 'true', 'btcMapFixture=on'],
      ['circles-fixture', 'quiet', 'circlesFixture=quiet'],
      ['dev-scenario', 'card:active', 'scenario=card%3Aactive'],
    ];
    for (const [name, on, query] of links)
      assert.deepEqual(await devSwitchFixture({ name, on }), {
        link: `blink://dev-switch?${query}`,
      });
  });

  it('asks for a location near the merchants with the nearby map', async () => {
    assert.deepEqual(await devSwitchFixture({ name: 'btcmap-fixture', on: 'nearby' }), {
      link: 'blink://dev-switch?btcMapFixture=on',
      nearby: 'true',
    });
  });

  it('refuses a switch it does not know, or a state that is not true or false', async () => {
    await assert.rejects(
      devSwitchFixture({ name: 'dev-scenario' }),
      /dev-scenario requires a scenario key/,
    );
    await assert.rejects(devSwitchFixture({ name: 'x', on: 'true' }), /no switch "x"/);
    await assert.rejects(devSwitchFixture({ on: 'true' }), /no switch "undefined"/);
    await assert.rejects(devSwitchFixture({ name: 'non-custodial' }), /not "undefined"/);
    await assert.rejects(devSwitchFixture({ name: 'non-custodial', on: 'yes' }), /not "yes"/);
  });
});
