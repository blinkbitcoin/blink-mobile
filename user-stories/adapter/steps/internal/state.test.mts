import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { credentials, runFixture, setDevSwitch } from '@blinkbitcoin/story-contract/dsl';
import { i18nStringCatalog, jsonAppMap, stepTester } from '@blinkbitcoin/story-contract/testing';
import appMap from '../../app-map.mts';
import en from '../../app-strings.mts';
import slice from './state.mts';

const steps = stepTester(slice, i18nStringCatalog(en), jsonAppMap(appMap));

describe('the steps that say which account a story starts in', () => {
  it('asks the fixture for the account it names', async () => {
    const custodial = (level?: string) =>
      runFixture('account', { kind: 'custodial', ...(level === undefined ? {} : { level }) });
    for (const [line, account] of [
      ['I am logged in to a custodial account', custodial()],
      ['my account is custodial', custodial()],
      ['I am logged in to a custodial account at Level 0', custodial('0')],
      ['I am logged in to a custodial account at Level 2', custodial('2')],
      ['I am not logged in', runFixture('account', { kind: 'logged-out' })],
    ] as const)
      assert.deepEqual(await steps.actions(`Given ${line}`), [account], line);
  });

  it('starts on Home in whichever kind of account the story runs in', async () => {
    const [account, ...toHome] = await steps.actions('Given I am logged in on Home');
    assert.deepEqual(account, runFixture('account', {}));
    assert.ok(toHome.length > 0);
  });

  it('says a non-custodial wallet needs the Breez key', async () => {
    for (const [line, mode] of [
      ['Given my active account is non-custodial', {}],
      ['Given my active account is non-custodial in Incognito Mode', { mode: 'incognito' }],
    ] as const) {
      const resolution = await steps.resolve(line);
      assert.ok(resolution.kind === 'resolved');
      assert.deepEqual(resolution.actions, [
        runFixture('account', { kind: 'non-custodial', ...mode }),
      ]);
      assert.deepEqual(
        resolution.requirements.map(({ kind }) => kind),
        [credentials('breez')],
      );
    }
  });

  it('switches non-custodial accounts on or off, and knows no third state', async () => {
    const line = (state: string) => `Given the non-custodial feature flag is ${state}`;
    assert.deepEqual(await steps.actions(line('on')), [setDevSwitch('non-custodial', true)]);
    assert.deepEqual(await steps.actions(line('off')), [setDevSwitch('non-custodial', false)]);
    assert.equal((await steps.resolve(line('sideways'))).kind, 'pending');
  });
});
