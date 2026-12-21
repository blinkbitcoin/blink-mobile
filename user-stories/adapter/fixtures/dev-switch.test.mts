import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { devSwitchFixture } from './dev-switch.mts';

describe('dev-switch fixture', () => {
  it('answers the developer screen’s row and button for the state asked for', async () => {
    assert.deepEqual(await devSwitchFixture({ name: 'non-custodial', on: 'true' }), {
      flag: 'nonCustodialEnabled',
      choice: 'On',
    });
    assert.deepEqual(await devSwitchFixture({ name: 'stable-balance', on: 'false' }), {
      flag: 'stableBalanceEnabled',
      choice: 'Off',
    });
    assert.deepEqual(await devSwitchFixture({ name: 'graphql-outage', on: 'true' }), {
      flag: 'GraphQL API',
      choice: 'Refused',
    });
    assert.deepEqual(await devSwitchFixture({ name: 'lnurl-outage', on: 'false' }), {
      flag: 'LNURL server',
      choice: 'Up',
    });
    assert.deepEqual(await devSwitchFixture({ name: 'send-fault', on: 'drop' }), {
      flag: 'Break custodial sends (staging)',
      choice: 'Drop the answer',
    });
    assert.deepEqual(await devSwitchFixture({ name: 'sanctioned-region', on: 'true' }), {
      flag: 'Sanctioned region',
      choice: 'On',
    });
    assert.deepEqual(await devSwitchFixture({ name: 'btcmap-fixture', on: 'nearby' }), {
      flag: 'BTC Map fixture',
      choice: 'On',
      nearby: 'true',
    });
    assert.deepEqual(await devSwitchFixture({ name: 'dev-scenario', on: 'card:active' }), {
      flag: 'Apply dev scenario',
      choice: 'Apply dev scenario',
      scenario: 'card:active',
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
