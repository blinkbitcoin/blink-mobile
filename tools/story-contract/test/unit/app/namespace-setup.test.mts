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
  rules: [{ namespaces: 'custodial', given: 'custodial' }],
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
    const { classify, orphans } = await namespaceClassifier(
      { fs: memoryFileSystem(), config: null, appMap: emptyAppMap() },
      STORIES,
    );
    assert.deepEqual(classify(facts('send-001--pay')), { namespaces: [], by: null, stale: null });
    assert.deepEqual(orphans, []);
  });

  it('classifies by the overlay on disk, then the rules; a missing overlay is empty', async () => {
    const fs = overlay({ 'send-001--pay': { namespaces: ['logged-out'], hash: 'sha256:x' } });
    const { classify } = await namespaceClassifier(
      { fs, config: CONFIG, appMap: jsonAppMap(CONDITIONAL_MAP) },
      STORIES,
    );
    assert.deepEqual(classify(facts('send-001--pay')), {
      namespaces: ['logged-out'],
      by: 'overlay',
      stale: null,
    });
    assert.deepEqual(classify(facts('send-001--refund', ['a custodial account'])), {
      namespaces: ['custodial'],
      by: 'rule: rule 1',
      stale: null,
    });
    const none = await namespaceClassifier(
      { fs: memoryFileSystem(), config: CONFIG, appMap: emptyAppMap() },
      STORIES,
    );
    assert.deepEqual(none.classify(facts('send-001--pay')), {
      namespaces: ['unclassified'],
      by: null,
      stale: null,
    });
  });

  it('lists overlay entries for no scenario rather than failing', async () => {
    const { orphans } = await setup(
      overlay({ 'send-009--gone': { namespaces: 'custodial', hash: 'sha256:x' } }),
    );
    assert.deepEqual(orphans, [{ entry: "the namespace overlay's send-009--gone" }]);
  });

  it('fails on an overlay that is no JSON, or a map naming no namespace', async () => {
    await assert.rejects(
      setup(memoryFileSystem({ '/s/namespaces.json': '{' })),
      failsWith('config', '/s/namespaces.json: '),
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
