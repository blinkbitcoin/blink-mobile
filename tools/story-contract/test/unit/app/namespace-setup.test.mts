import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { emptyAppMap, jsonAppMap } from '../../../src/adapters/json-app-map.mts';
import { namespaceClassifier } from '../../../src/app/namespace-setup.mts';
import type { StoryScenarios } from '../../../src/app/read-stories.mts';
import type { ScenarioFacts } from '../../../src/domain/classify.mts';
import { StoryContractError } from '../../../src/domain/errors.mts';
import { type NamespaceConfig, parseNamespaceConfig } from '../../../src/domain/namespaces.mts';
import { CONDITIONAL_MAP } from '../../support/app-map.mts';
import { memoryFileSystem } from '../../support/fakes.mts';

const CONFIG = parseNamespaceConfig({
  tag: 'account',
  values: { custodial: 'Hosted.', 'non-custodial': 'Self.', 'logged-out': 'None.' },
  overrides: '/s/namespaces.json',
  rules: [{ namespace: 'custodial', given: 'custodial' }],
}) as NamespaceConfig;

const STORIES = [
  {
    entry: { id: 'send-001' },
    scenarios: [{ slug: 'pay' }, { slug: 'refund' }],
  },
] as unknown as StoryScenarios[];

const facts = (key: string, givens: string[] = []): ScenarioFacts => ({
  key,
  hash: 'sha256:x',
  area: 'send',
  tags: [],
  feature: '',
  scenario: '',
  givens,
});

const overlay = (scenarios: unknown) =>
  memoryFileSystem({ '/s/namespaces.json': JSON.stringify({ scenarios }) });

const failsWith = (code: string, fragment: string) => (error: unknown) =>
  error instanceof StoryContractError && error.code === code && error.message.includes(fragment);

const setup = (fs: ReturnType<typeof memoryFileSystem>, appMap = emptyAppMap()) =>
  namespaceClassifier({ fs, config: CONFIG, appMap }, STORIES);

describe('namespaceClassifier', () => {
  it('classifies nothing for a consumer without namespaces', async () => {
    const classify = await namespaceClassifier(
      { fs: memoryFileSystem(), config: null, appMap: emptyAppMap() },
      STORIES,
    );
    assert.deepEqual(classify(facts('send-001--pay')), { namespace: null, by: null });
  });

  it('classifies by the overlay on disk, then the rules; a missing overlay is empty', async () => {
    const fs = overlay({ 'send-001--pay': { namespace: 'logged-out', hash: 'sha256:x' } });
    const classify = await namespaceClassifier(
      { fs, config: CONFIG, appMap: jsonAppMap(CONDITIONAL_MAP) },
      STORIES,
    );
    assert.deepEqual(classify(facts('send-001--pay')), { namespace: 'logged-out', by: 'overlay' });
    assert.deepEqual(classify(facts('send-001--refund', ['a custodial account'])), {
      namespace: 'custodial',
      by: 'rule: rule 1',
    });
    const none = await namespaceClassifier(
      { fs: memoryFileSystem(), config: CONFIG, appMap: emptyAppMap() },
      STORIES,
    );
    assert.deepEqual(none(facts('send-001--pay')), { namespace: 'unclassified', by: null });
  });

  it('fails on an overlay that is no JSON, names no scenario, or a map naming no namespace', async () => {
    await assert.rejects(
      setup(memoryFileSystem({ '/s/namespaces.json': '{' })),
      failsWith('config', '/s/namespaces.json: '),
    );
    await assert.rejects(
      setup(overlay({ 'send-009--gone': { namespace: 'custodial', hash: 'sha256:x' } })),
      failsWith('invalid-override', 'send-009--gone'),
    );
    const typo = jsonAppMap({
      ...CONDITIONAL_MAP,
      screens: CONDITIONAL_MAP.screens.map((screen) =>
        screen.route === 'profile'
          ? { ...screen, reach: { from: 'Home', actions: [], namespaces: ['custodail'] } }
          : screen,
      ),
    });
    await assert.rejects(
      setup(memoryFileSystem(), typo),
      failsWith('config', 'the app map names namespaces the config does not: custodail'),
    );
  });
});
