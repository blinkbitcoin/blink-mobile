import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  checkClassifications,
  parseClassifyOutput,
  planClassifyBatches,
  renderOverlay,
} from '../../../src/domain/classification.mts';
import type { ScenarioFacts } from '../../../src/domain/classify.mts';
import { type NamespaceConfig, parseNamespaceConfig } from '../../../src/domain/namespaces.mts';

const CONFIG = parseNamespaceConfig({
  tag: 'account',
  values: { custodial: 'Hosted.', 'logged-out': 'None.' },
  overrides: 'o.json',
}) as NamespaceConfig;

const facts = (key: string): ScenarioFacts => ({
  key,
  hash: `sha256:${key}`,
  area: 'send',
  tags: [],
  feature: '',
  scenario: key,
  givens: [],
});

const answer = (scenario: string, namespace: string) => ({ scenario, namespace, why: 'w' });

describe('classification', () => {
  it('cuts the first scenarios into batches named by their keys', () => {
    const scenarios = ['a-001--x', 'a-002--x', 'a-003--x'].map(facts);
    const batches = planClassifyBatches(scenarios, { top: 3, size: 2 });
    assert.deepEqual(
      batches.map((batch) => batch.scenarios.map((item) => item.key)),
      [['a-001--x', 'a-002--x'], ['a-003--x']],
    );
    assert.match(batches[0]?.name ?? '', /^namespaces-[0-9a-f]{8}$/);
    assert.notEqual(batches[0]?.name, batches[1]?.name);
    assert.equal(planClassifyBatches(scenarios, { top: 1, size: 2 })[0]?.scenarios.length, 1);
    assert.deepEqual(planClassifyBatches([], { top: 9, size: 2 }), []);
  });

  it('reads the answer, or nothing when it is out of shape', () => {
    const item = { scenario: 'a-001--x', namespace: 'custodial', why: 'It says so.' };
    assert.deepEqual(parseClassifyOutput({ classifications: [item] }), [item]);
    for (const bad of [
      null,
      {},
      { classifications: [{ scenario: 'a' }] },
      { classifications: 'x' },
    ])
      assert.equal(parseClassifyOutput(bad), null, JSON.stringify(bad));
  });

  it("keeps an answer for a scenario of the batch in a declared namespace, with the scenario's hash", () => {
    const [batch] = planClassifyBatches(['a-001--x', 'a-002--x', 'a-003--x'].map(facts), {
      top: 9,
      size: 9,
    });
    const { valid, rejected } = checkClassifications(CONFIG, batch ?? { name: '', scenarios: [] }, [
      answer('a-001--x', 'custodial'),
      answer('a-001--x', 'logged-out'),
      answer('a-002--x', 'unsure'),
      answer('a-003--x', 'any'),
      answer('a-009--x', 'custodial'),
    ]);
    assert.deepEqual(
      [...valid],
      [['a-001--x', { namespace: 'custodial', hash: 'sha256:a-001--x', why: 'w' }]],
    );
    assert.deepEqual(
      rejected.map((item) => item.reason),
      [
        'answered twice',
        'the model is unsure',
        'names no namespace: "any"',
        'names no scenario of the batch',
      ],
    );
    assert.equal(rejected[0]?.proposal, 'a-001--x: logged-out (w)');
  });

  it('writes entries as the overlay file holds them', () => {
    const entries = new Map([['a-001--x', { namespace: 'custodial', hash: 'sha256:h', why: 'w' }]]);
    assert.deepEqual(renderOverlay('c', entries), {
      $comment: 'c',
      scenarios: { 'a-001--x': { namespace: 'custodial', hash: 'sha256:h', why: 'w' } },
    });
  });
});
