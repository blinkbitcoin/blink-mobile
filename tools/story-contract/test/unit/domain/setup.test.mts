import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { withSetup } from '../../../src/domain/setup.mts';
import { launch, runFixture, tap, text } from '../../../src/dsl/index.mts';

const ACCOUNT = { name: 'account', params: { kind: 'custodial' } };

describe('withSetup', () => {
  it('leaves a plan without a variant fixture as it is', () => {
    const actions = [launch(), tap(text('Send'))];
    assert.equal(withSetup(actions, null), actions);
  });

  it('runs the fixture right after the launch', () => {
    assert.deepEqual(withSetup([launch(), tap(text('Send'))], ACCOUNT), [
      launch(),
      runFixture('account', { kind: 'custodial' }),
      tap(text('Send')),
    ]);
  });

  it('runs it first when the plan does not start with a launch', () => {
    assert.deepEqual(withSetup([tap(text('Send'))], ACCOUNT), [
      runFixture('account', { kind: 'custodial' }),
      tap(text('Send')),
    ]);
  });

  it('folds the steps’ compatible requests of the same fixture into it', () => {
    const actions = [
      launch(),
      runFixture('account', { kind: 'custodial', level: '1' }),
      runFixture('card', { status: 'frozen' }),
      runFixture('account', { username: 'alice' }),
      tap(text('Card')),
    ];
    assert.deepEqual(withSetup(actions, ACCOUNT), [
      launch(),
      runFixture('account', { kind: 'custodial', level: '1', username: 'alice' }),
      runFixture('card', { status: 'frozen' }),
      tap(text('Card')),
    ]);
  });

  it('leaves a request that contradicts the variant where the step put it', () => {
    const actions = [
      launch(),
      runFixture('account', { level: '0' }),
      tap(text('Upgrade')),
      runFixture('account', { level: '1' }),
    ];
    assert.deepEqual(withSetup(actions, ACCOUNT), [
      launch(),
      runFixture('account', { kind: 'custodial', level: '0' }),
      tap(text('Upgrade')),
      runFixture('account', { level: '1' }),
    ]);
  });
});
