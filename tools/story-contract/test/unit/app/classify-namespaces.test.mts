import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { acceptProposal } from '../../../src/app/accept-proposal.mts';
import { cacheKey } from '../../../src/app/cached-proposer.mts';
import {
  classifyContext,
  estimateClassification,
  proposedOverlayFile,
  runClassification,
} from '../../../src/app/classify-namespaces.mts';
import { type ClassifyBatch, planClassifyBatches } from '../../../src/domain/classification.mts';
import type { ScenarioFacts } from '../../../src/domain/classify.mts';
import { StoryContractError } from '../../../src/domain/errors.mts';
import type { LlmRequest } from '../../../src/domain/llm.mts';
import { type NamespaceConfig, parseNamespaceConfig } from '../../../src/domain/namespaces.mts';
import { toText } from '../../../src/domain/text.mts';
import { memoryFileSystem } from '../../support/fakes.mts';
import { answer, fakeProposer } from '../../support/llm.mts';

const CONFIG = parseNamespaceConfig({
  tag: 'account',
  values: { custodial: 'A hosted account.', 'logged-out': 'No account yet.' },
  overrides: '/s/adapter/namespaces.json',
}) as NamespaceConfig;

const facts = (key: string): ScenarioFacts => ({
  key,
  hash: `sha256:${key}`,
  area: 'send',
  tags: [],
  feature: '',
  scenario: `Scenario ${key}`,
  givens: [],
});

const BATCHES = planClassifyBatches(['send-001--pay', 'send-002--refund'].map(facts), {
  top: 9,
  size: 1,
});
const [ONE, TWO] = BATCHES as [ClassifyBatch, ClassifyBatch];

const WS = {
  config: CONFIG,
  outputDir: '/s',
  features: new Map([['send-001', 'send/send-001.feature']]),
};

const classified = (scenario: string, namespaces: string[]) =>
  answer({ classifications: [{ scenario, namespaces, why: 'The Given says so.' }] });

const read = (fs: ReturnType<typeof memoryFileSystem>, file: string) =>
  toText(fs.files.get(file) ?? new Uint8Array());

describe('runClassification', () => {
  it('sends the namespaces and the stories, and writes what checks out for review', async () => {
    const fs = memoryFileSystem({ '/s/send/send-001.feature': 'Feature: As a user\n' });
    const proposer = fakeProposer({
      answers: [classified('send-001--pay', ['custodial']), classified('send-002--refund', [])],
    });
    const result = await runClassification({ fs, proposer }, WS, BATCHES);
    const [first, second] = proposer.requests as [LlmRequest, LlmRequest];
    assert.match(
      first.context,
      /^You classify the scenarios[\s\S]*## Namespaces\n\n- custodial: A hosted account\.\n- logged-out: No account yet\.$/,
    );
    assert.match(
      first.prompt,
      /## Scenarios to classify\n\n- send-001--pay \(story send-001\): "Scenario send-001--pay"/,
    );
    assert.match(first.prompt, /### send-001\n\n```gherkin\nFeature: As a user\n```/);
    assert.match(second.prompt, /### send-002\n\n```gherkin\n\n```/);
    const file = proposedOverlayFile(CONFIG, ONE.name);
    assert.equal(file, `/s/adapter/proposed/${ONE.name}.json`);
    assert.deepEqual(JSON.parse(read(fs, file)).scenarios, {
      'send-001--pay': {
        namespaces: ['custodial'],
        hash: 'sha256:send-001--pay',
        why: 'The Given says so.',
      },
    });
    assert.deepEqual(
      result.batches.map((batch) => [batch.valid, batch.rejected, batch.files.length]),
      [
        [1, 0, 1],
        [0, 1, 1],
      ],
    );
    assert.match(read(fs, `/s/adapter/proposed/rejected/${TWO.name}.md`), /the model is unsure/);
    assert.equal(result.stopped, null);
  });

  it('rejects an answer out of shape as a whole, and stops at a ceiling, keeping what it did', async () => {
    const fs = memoryFileSystem();
    const proposer = fakeProposer({
      answers: [answer('nonsense'), new StoryContractError('budget', 'the run may make 1 request')],
    });
    const result = await runClassification({ fs, proposer }, WS, BATCHES);
    assert.deepEqual(
      result.batches.map((batch) => batch.rejected),
      [1],
    );
    assert.equal(result.stopped, 'the run may make 1 request; 1 batches left');
    await assert.rejects(
      runClassification(
        { fs, proposer: fakeProposer({ answers: [new Error('boom')] }) },
        WS,
        BATCHES,
      ),
      /boom/,
    );
  });

  it('estimates each batch, and says which answers are cached', async () => {
    const fs = memoryFileSystem();
    const proposer = fakeProposer({ tokens: 4_200 });
    const first = await estimateClassification(
      { fs, proposer },
      { ...WS, cacheDir: '/c' },
      BATCHES,
    );
    assert.deepEqual(
      first.map((item) => [item.scenarios, item.inputTokens, item.cached]),
      [
        [1, 4_200, false],
        [1, 4_200, false],
      ],
    );
    await runClassification({ fs: memoryFileSystem(), proposer }, WS, BATCHES.slice(0, 1));
    const [sent] = proposer.requests;
    fs.files.set(
      `/c/${cacheKey(proposer, sent ?? (await Promise.reject()))}.json`,
      new Uint8Array(),
    );
    const again = await estimateClassification(
      { fs, proposer },
      { ...WS, cacheDir: '/c' },
      BATCHES,
    );
    assert.deepEqual(
      again.map((item) => item.cached),
      [true, false],
    );
    assert.equal(proposer.requests.length, 1);
    assert.match(classifyContext(CONFIG), /Answer an empty list when the story does not say/);
  });
});

const proposal = (scenarios: unknown) => JSON.stringify({ $comment: 'proposed', scenarios });
const entry = (namespace: string, hash = 'sha256:h') => ({
  namespaces: [namespace],
  hash,
  why: 'w',
});

describe('accepting a reviewed classification', () => {
  const dirs = {
    steps: '/s/steps',
    overrides: '/s/overrides',
    namespaces: '/s/adapter/namespaces.json',
  };

  it('merges the entries into the overlay in key order, keeping its comment, and drops the file', async () => {
    const fs = memoryFileSystem({
      '/s/adapter/namespaces.json': JSON.stringify({
        $comment: 'live',
        scenarios: { 'b--x': entry('custodial') },
      }),
      '/s/adapter/proposed/namespaces-1.json': proposal({
        'c--x': entry('logged-out'),
        'a--x': entry('custodial'),
      }),
    });
    assert.deepEqual(await acceptProposal(fs, dirs, '/s/adapter/proposed/namespaces-1.json'), [
      '/s/adapter/namespaces.json',
    ]);
    const overlay = JSON.parse(read(fs, '/s/adapter/namespaces.json'));
    assert.equal(overlay.$comment, 'live');
    assert.deepEqual(Object.keys(overlay.scenarios), ['a--x', 'b--x', 'c--x']);
    assert.equal(fs.files.has('/s/adapter/proposed/namespaces-1.json'), false);
  });

  it('starts the overlay when there is none, and refuses a key it has or a file that is no JSON', async () => {
    const fs = memoryFileSystem({
      '/s/adapter/proposed/namespaces-1.json': proposal({ 'a--x': entry('custodial') }),
      '/s/adapter/proposed/namespaces-2.json': proposal({ 'a--x': entry('logged-out') }),
      '/s/adapter/proposed/namespaces-3.json': '{',
      '/s/adapter/proposed/namespaces-4.json': JSON.stringify({ $comment: 'none' }),
    });
    await acceptProposal(fs, dirs, '/s/adapter/proposed/namespaces-1.json');
    assert.match(
      JSON.parse(read(fs, '/s/adapter/namespaces.json')).$comment,
      /^Reviewed namespaces/,
    );
    await assert.rejects(
      acceptProposal(fs, dirs, '/s/adapter/proposed/namespaces-2.json'),
      /namespaces\.json has a--x already; nothing accepted/,
    );
    await assert.rejects(
      acceptProposal(fs, dirs, '/s/adapter/proposed/namespaces-3.json'),
      /namespaces-3\.json: .*; nothing accepted/,
    );
    await acceptProposal(fs, dirs, '/s/adapter/proposed/namespaces-4.json');
    assert.deepEqual(Object.keys(JSON.parse(read(fs, '/s/adapter/namespaces.json')).scenarios), [
      'a--x',
    ]);
    await assert.rejects(
      acceptProposal(fs, { ...dirs, namespaces: null }, '/s/adapter/proposed/namespaces-2.json'),
      /is not a proposal/,
    );
    await assert.rejects(
      acceptProposal(fs, dirs, '/s/adapter/proposed/notes.md'),
      /is not a proposal/,
    );
  });

  it('replaces an entry reviewed against an older version of the scenario', async () => {
    const fs = memoryFileSystem({
      '/s/adapter/namespaces.json': JSON.stringify({
        scenarios: { 'a--x': entry('custodial', 'sha256:old') },
      }),
      '/s/adapter/proposed/namespaces-1.json': proposal({ 'a--x': entry('logged-out') }),
    });
    await acceptProposal(fs, dirs, '/s/adapter/proposed/namespaces-1.json');
    assert.deepEqual(
      JSON.parse(read(fs, '/s/adapter/namespaces.json')).scenarios['a--x'],
      entry('logged-out'),
    );
  });
});
