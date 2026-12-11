import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { StoryContractError } from '../../../src/domain/errors.mts';
import {
  ALL_FLOWS,
  flowName,
  flowStem,
  inScope,
  overrideFile,
  scenarioSlugs,
} from '../../../src/domain/flows.mts';

describe('flow layout', () => {
  it('names a flow and its override after the story and the scenario slug', () => {
    assert.equal(flowName('send-001', 'pay'), 'send-001--pay');
    assert.equal(
      flowStem({ namespace: null, area: 'send', storyId: 'send-001', slug: 'pay' }),
      'send/send-001--pay',
    );
    assert.equal(
      flowStem({ namespace: 'custodial', area: 'send', storyId: 'send-001', slug: 'pay' }),
      'custodial/send/send-001--pay',
    );
    assert.equal(overrideFile('send-001', 'pay'), 'send-001--pay.yaml');
  });

  it('slugs scenario names, by position when a name has no letters', () => {
    assert.deepEqual(scenarioSlugs('send-001', ['Pay an invoice', '¿¡!', 'Café']), [
      'pay-an-invoice',
      'scenario-2',
      'cafe',
    ]);
  });

  it('fails when two scenarios of a story slug the same', () => {
    assert.throws(
      () => scenarioSlugs('send-001', ['Pay', 'pay!']),
      (error: unknown) =>
        error instanceof StoryContractError &&
        error.code === 'duplicate-scenario' &&
        error.message === 'send-001 has two scenarios named "pay" once slugged',
    );
  });

  it('scopes a compile to everything, an area or a story; top-level files are shared', () => {
    const paths = [
      'config.yaml',
      'send/send-001--a.yaml',
      'send/send-002--a.yaml',
      'home/home-001--a.yaml',
    ];
    const within = (scope: Parameters<typeof inScope>[0]) =>
      paths.filter((path) => inScope(scope, path));
    assert.deepEqual(within(ALL_FLOWS), paths);
    assert.deepEqual(within({ area: 'send', storyId: null }), paths.slice(0, 3));
    assert.deepEqual(within({ area: 'send', storyId: 'send-002' }), [
      'config.yaml',
      'send/send-002--a.yaml',
    ]);
    const namespaced = ['custodial/send/send-001--a.yaml', 'any/home/home-001--a.yaml'];
    assert.deepEqual(
      namespaced.filter((path) => inScope({ area: 'send', storyId: 'send-001' }, path)),
      ['custodial/send/send-001--a.yaml'],
    );
  });
});
