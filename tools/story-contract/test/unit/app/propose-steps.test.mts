import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { openStringCatalog } from '../../../src/adapters/i18n-string-catalog.mts';
import { libraryStepResolver } from '../../../src/adapters/library-step-resolver.mts';
import { renderOverride } from '../../../src/adapters/yaml-override-store.mts';
import { acceptProposal } from '../../../src/app/accept-proposal.mts';
import { estimateProposals } from '../../../src/app/estimate-proposals.mts';
import { llmStepResolver } from '../../../src/app/llm-step-resolver.mts';
import { renderBatchPrompt, renderContext } from '../../../src/app/proposal-prompt.mts';
import {
  type BatchOutcome,
  type ProposeDeps,
  type ProposeWorkspace,
  planProposals,
  runProposals,
} from '../../../src/app/propose-steps.mts';
import { StoryContractError } from '../../../src/domain/errors.mts';
import type { LlmRequest } from '../../../src/domain/llm.mts';
import type { ManifestEntry } from '../../../src/domain/manifest.mts';
import type { ProposalBatch } from '../../../src/domain/proposal-batches.mts';
import { toText } from '../../../src/domain/text.mts';
import { expectVisible, text, When } from '../../../src/dsl/index.mts';
import { outcome } from '../../support/builders.mts';
import { type MemoryFileSystem, memoryFileSystem } from '../../support/fakes.mts';
import { answer, type FakeOptions, type FakeProposer, fakeProposer } from '../../support/llm.mts';

const STEPS = '/u/adapter/steps';
const OVERRIDES = '/u/overrides';
const ACTION = { kind: 'expectVisible', target: { kind: 'text', value: 'Review' } };
const DEFINITION = "When('review opens', () => [expectVisible(text('Review'))])";

const entry = (id: string, shots: string[]): ManifestEntry =>
  ({ id, area: 'send', file: `send/${id}.feature`, shots }) as unknown as ManifestEntry;

const OUTCOMES = [
  outcome({
    storyId: 'send-001',
    slug: 'pay',
    status: { kind: 'pending', reason: '' },
    pending: [{ step: 'When review opens', kind: 'unmatched', detail: '' }],
  }),
];

const PROPOSAL = {
  steps: [
    {
      pattern: 'When review opens',
      definition: DEFINITION,
      examples: [{ line: 'When review opens', actions: JSON.stringify([ACTION]) }],
    },
  ],
  overrides: [
    { scenario: 'send-001--pay', requires: [], actions: JSON.stringify([ACTION]) },
    { scenario: 'send-001--gone', requires: [], actions: '[]' },
  ],
};

const setUp = (
  answers: FakeOptions['answers'],
  billing: 'subscription' | 'pay-per-token' = 'subscription',
) => {
  const fs = memoryFileSystem({
    '/u/send/send-001.feature': 'Feature: Pay\n  Scenario: Pay\n    When review opens\n',
    '/u/shots/send-001-1.webp': 'img',
    '/u/shots/a.svg': '<svg/>',
  });
  const proposer = fakeProposer({ answers, billing });
  const deps: ProposeDeps = {
    fs,
    proposer,
    renderOverride,
    typeChecker: { check: async () => [] },
    loader: {
      load: async () => ({
        default: [When('review opens', () => [expectVisible(text('Review'))])],
      }),
    },
    resolverFor: (definitions) =>
      libraryStepResolver({ definitions, catalog: openStringCatalog() }),
    fixtures: null,
  };
  const ws: ProposeWorkspace = {
    dirs: {
      steps: STEPS,
      overrides: OVERRIDES,
      testing: '/lib/src/testing/index.mts',
      strings: '/app/en.ts',
      appMap: null,
    },
    requests: {
      outputDir: '/u',
      entries: new Map([
        [
          'send-001',
          entry('send-001', ['shots/send-001-1.webp', 'shots/missing.webp', 'https://x/y.webp']),
        ],
      ]),
      context: 'CONTEXT',
    },
    sources: [
      { specifier: '../../../lib/src/dsl/index.mts', names: ['When', 'expectVisible', 'text'] },
    ],
    live: [],
    catalog: openStringCatalog(),
    fixtures: null,
    existingOverrides: new Set(),
    hashes: new Map([['send-001--pay', 'sha256:abc']]),
    outcomes: OUTCOMES,
  };
  return { fs, proposer, deps, ws };
};

const batches = () => planProposals(OUTCOMES, { area: null, top: 10, order: 'frequency' });

const read = (fs: MemoryFileSystem, file: string): string =>
  toText(fs.files.get(file) ?? new Uint8Array());

const firstRequest = (proposer: FakeProposer): LlmRequest => proposer.requests[0] as LlmRequest;

describe('propose', () => {
  it('sends each batch with the shared context, its story and screenshots, and writes what checks out', async () => {
    const { fs, proposer, deps, ws } = setUp([answer(PROPOSAL)]);
    const name = (batches()[0] as ProposalBatch).name;
    const result = await runProposals(deps, ws, batches());
    const sent = firstRequest(proposer);
    assert.equal(sent.context, 'CONTEXT');
    assert.match(
      sent.prompt,
      /`When review opens` \(1 steps\)[\s\S]*Feature: Pay[\s\S]*Screenshots attached, in order: send-001-1\.webp\./,
    );
    assert.deepEqual(sent.images, [{ path: '/u/shots/send-001-1.webp', mediaType: 'image/webp' }]);
    assert.deepEqual(result, {
      stopped: null,
      batches: [
        {
          batch: name,
          steps: 1,
          overrides: 1,
          rejected: 1,
          files: [
            `${STEPS}/proposed/${name}.mts`,
            `${STEPS}/proposed/${name}.test.mts`,
            `${OVERRIDES}/proposed/send-001--pay.yaml`,
            `${OVERRIDES}/proposed/rejected/${name}.md`,
          ],
        },
      ],
    });
    const module = read(fs, `${STEPS}/proposed/${name}.mts`);
    assert.match(module, /^\/\/ Proposed by story-contract propose \(fake, claude-opus-5-5\)/);
    const test = read(fs, `${STEPS}/proposed/${name}.test.mts`);
    assert.match(test, /from '\.\.\/\.\.\/\.\.\/\.\.\/lib\/src\/testing\/index\.mts'/);
    assert.match(test, /import strings from '\.\.\/\.\.\/\.\.\/\.\.\/app\/en\.ts'/);
    assert.equal(
      read(fs, `${OVERRIDES}/proposed/send-001--pay.yaml`),
      'hash: sha256:abc\nactions:\n  - { kind: expectVisible, target: { kind: text, value: Review } }\n',
    );
    assert.match(
      read(fs, `${OVERRIDES}/proposed/rejected/${name}.md`),
      /- \*\*names no pending scenario of the batch\*\*\n\n {2}```\n {2}send-001--gone: \[\]\n {2}```/,
    );
  });

  it('keeps an answer out of shape as the batch rejected, and stops on a ceiling or a failing provider', async () => {
    const shape = setUp([answer('nonsense')]);
    const [batch] = batches();
    const result = await runProposals(shape.deps, shape.ws, batches());
    assert.equal(result.batches[0]?.rejected, 1);
    assert.match(
      read(shape.fs, `${STEPS}/proposed/rejected/${(batch as ProposalBatch).name}.md`),
      /the proposal has no object at the top/,
    );
    for (const code of ['budget', 'llm'] as const) {
      const stopped = setUp([new StoryContractError(code, 'enough')]);
      assert.deepEqual(await runProposals(stopped.deps, stopped.ws, batches()), {
        batches: [],
        stopped: 'enough; 1 batches left',
      });
    }
    const broken = setUp([new Error('boom')]);
    await assert.rejects(runProposals(broken.deps, broken.ws, batches()), /boom/);
    const other = setUp([answer(PROPOSAL)]);
    other.deps.typeChecker.check = async () => {
      throw new StoryContractError('usage', 'tsc');
    };
    await assert.rejects(runProposals(other.deps, other.ws, batches()), /tsc/);
  });

  it('writes nothing for a batch with nothing valid', async () => {
    const { fs, deps, ws } = setUp([answer({ steps: [], overrides: [] })]);
    const result = await runProposals(deps, ws, batches());
    assert.deepEqual(result.batches[0]?.files, []);
    assert.equal(fs.files.size, 3);
  });

  it('estimates each batch without sending it: tokens, screenshots, cache, and the cost when paid', async () => {
    const free = setUp([]);
    const [estimate] = await estimateProposals(
      free.deps,
      { ...free.ws, cacheDir: '/c' },
      batches(),
    );
    assert.deepEqual(
      { ...estimate, batch: '' },
      {
        batch: '',
        patterns: 1,
        steps: 1,
        images: 1,
        inputTokens: 1_000,
        outputTokens: 1_500,
        cached: false,
        costUsd: null,
        worstCostUsd: null,
      },
    );
    assert.equal(free.proposer.requests.length, 0);
    const paid = setUp([], 'pay-per-token');
    const [cost] = await estimateProposals(paid.deps, { ...paid.ws, cacheDir: '/c' }, batches());
    assert.equal(cost?.costUsd, (1_000 * 4 + 1_500 * 20) / 1_000_000);
    assert.equal(cost?.worstCostUsd, (1_000 * 4 + 32_000 * 20) / 1_000_000);
  });

  it('sends what it has: no feature or story it cannot find, no shot that is not an image, none to a text-only provider', async () => {
    const { deps, ws, proposer } = setUp([answer({ steps: [], overrides: [] })]);
    const odd = outcome({
      storyId: 'send-404',
      slug: 'x',
      status: { kind: 'pending', reason: '' },
      pending: [{ step: 'When review opens', kind: 'unmatched', detail: '' }],
    });
    const entries = new Map([['send-001', entry('send-002', ['shots/a.svg'])]]);
    const textOnly = { ...deps, proposer: fakeProposer({ images: false }) };
    const plan = planProposals([...OUTCOMES, odd], { area: null, top: 1, order: 'frequency' });
    await runProposals(deps, { ...ws, requests: { ...ws.requests, entries } }, plan);
    assert.deepEqual(firstRequest(proposer).images, []);
    assert.match(firstRequest(proposer).prompt, /### send-002\n\n```gherkin\n\n```/);
    await runProposals(textOnly, ws, plan);
    assert.match(
      firstRequest(textOnly.proposer as FakeProposer).prompt,
      /this provider takes text only/,
    );
    const open = { ...ws, dirs: { ...ws.dirs, strings: null } };
    const written = setUp([answer(PROPOSAL)]);
    const [result] = (await runProposals(written.deps, open, batches())).batches;
    const test = read(written.fs, (result as BatchOutcome).files[1] as string);
    assert.match(test, /const steps = stepTester\(proposed\);/);
  });

  it('renders the context in a fixed order, keeping only strings short enough to be labels', () => {
    const context = renderContext({
      reference: [
        { name: 'docs/steps.md', text: '# Steps' },
        { name: 'ir.mts', text: 'type A = 1;' },
      ],
      helpers: [{ name: 'routes.mts', text: 'export const r = 1;' }],
      library: [{ name: 'nav.mts', text: 'export default [];' }],
      strings: ['Send', 'x'.repeat(121)],
      appMap: '',
      fixtures: '',
    });
    assert.match(
      context,
      /## The DSL\n\n### docs\/steps\.md\n\n```md\n# Steps\n```\n\n### ir\.mts\n\n```ts/,
    );
    assert.match(context, /## The app's strings\n\n\["Send"\]$/);
    const mapped = renderContext({
      reference: [],
      helpers: [],
      library: [],
      strings: [],
      appMap: '- Home [Tabs] "Home": start › tap a11yLabel "Home"',
      fixtures: '',
    });
    assert.match(
      mapped,
      /## The app's strings\n\n\[\]\n\n## The app's screens \(the app map navigateTo reads\)\n\nEach screen: [^\n]+\n\n- Home \[Tabs\] "Home": start › tap a11yLabel "Home"$/,
    );
    const batch = { name: 'llm-1', patterns: [] };
    assert.match(
      renderBatchPrompt({ batch, stories: [], images: [], withImages: false }),
      /this provider takes text only/,
    );
    assert.match(
      renderBatchPrompt({ batch, stories: [], images: [], withImages: true }),
      /these stories have none/,
    );
  });
});

const resolver = (answers: FakeOptions['answers']) => {
  const proposer = fakeProposer({ answers });
  return {
    proposer,
    resolver: llmStepResolver({ proposer, context: 'C', catalog: openStringCatalog() }),
  };
};

describe('the LLM slot in runtime mode', () => {
  const input = {
    storyId: 'send-001',
    slug: 'pay',
    namespace: null,
    scenario: {
      name: 'Pay',
      steps: [{ keyword: 'When', text: 'review opens' }],
      hash: 'sha256:abc',
    },
  };
  it('plans a pending scenario from the proposed override, unreviewed, one request at a time', async () => {
    const { proposer, resolver: slot } = resolver([
      answer(PROPOSAL),
      answer({ steps: [], overrides: [] }),
    ]);
    const [planned, none] = await Promise.all([slot.resolve(input), slot.resolve(input)]);
    assert.deepEqual(planned, {
      kind: 'resolved',
      actions: [ACTION],
      requirements: [],
      by: 'llm fake (unreviewed)',
    });
    assert.deepEqual(none, { kind: 'abstain' });
    assert.match(
      proposer.requests[0]?.prompt ?? '',
      /# Scenario send-001--pay[\s\S]*When review opens/,
    );
  });

  it('abstains when the ceiling is reached or the answer is unusable, and fails on anything else', async () => {
    for (const failure of [
      new StoryContractError('budget', 'x'),
      new StoryContractError('llm', 'x'),
    ]) {
      assert.deepEqual(await resolver([failure]).resolver.resolve(input), { kind: 'abstain' });
    }
    assert.deepEqual(await resolver([answer('nonsense')]).resolver.resolve(input), {
      kind: 'abstain',
    });
    const { resolver: broken } = resolver([new Error('boom'), answer(PROPOSAL)]);
    await assert.rejects(broken.resolve(input), /boom/);
    assert.equal((await broken.resolve(input)).kind, 'resolved');
  });
});

describe('accept', () => {
  const dirs = { steps: STEPS, overrides: OVERRIDES, namespaces: null };

  it('moves a step module with its test into the library, its imports rewritten', async () => {
    const fs = memoryFileSystem({
      [`${STEPS}/proposed/llm-1.mts`]: "import { When } from '../../../../lib/dsl.mts';\n",
      [`${STEPS}/proposed/llm-1.test.mts`]: "import proposed from './llm-1.mts';\n",
    });
    assert.deepEqual(await acceptProposal(fs, dirs, `${STEPS}/proposed/llm-1.mts`), [
      `${STEPS}/llm-1.mts`,
      `${STEPS}/llm-1.test.mts`,
    ]);
    assert.equal(read(fs, `${STEPS}/llm-1.mts`), "import { When } from '../../../lib/dsl.mts';\n");
    assert.equal(read(fs, `${STEPS}/llm-1.test.mts`), "import proposed from './llm-1.mts';\n");
    assert.deepEqual(
      [...fs.files.keys()].filter((file) => file.includes('proposed')),
      [],
    );
  });

  it('moves an override as it is, and refuses anything else or an overwrite', async () => {
    const fs = memoryFileSystem({
      [`${OVERRIDES}/proposed/a--b.yaml`]: 'hash: x\n',
      [`${OVERRIDES}/proposed/c--d.yaml`]: 'hash: y\n',
      [`${OVERRIDES}/c--d.yaml`]: 'hash: z\n',
    });
    assert.deepEqual(await acceptProposal(fs, dirs, `${OVERRIDES}/proposed/a--b.yaml`), [
      `${OVERRIDES}/a--b.yaml`,
    ]);
    await assert.rejects(
      acceptProposal(fs, dirs, `${OVERRIDES}/proposed/c--d.yaml`),
      /c--d\.yaml exists already; nothing moved/,
    );
    await assert.rejects(
      acceptProposal(fs, dirs, `${OVERRIDES}/proposed/e--f.yaml`),
      /e--f\.yaml does not exist/,
    );
    for (const file of [
      `${STEPS}/proposed/x.test.mts`,
      `${STEPS}/proposed/rejected/x.md`,
      `${STEPS}/x.mts`,
      `${OVERRIDES}/proposed/x.md`,
    ])
      await assert.rejects(acceptProposal(fs, dirs, file), /is not a proposal/);
  });
});
