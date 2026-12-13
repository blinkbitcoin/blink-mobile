import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  i18nStringCatalog,
  openStringCatalog,
} from '../../../src/adapters/i18n-string-catalog.mts';
import { libraryStepResolver } from '../../../src/adapters/library-step-resolver.mts';
import { checkOverrides } from '../../../src/app/check-overrides.mts';
import { checkSteps, type StepCheckDeps } from '../../../src/app/check-steps.mts';
import { type FixtureCatalog, parseFixtureCatalog } from '../../../src/domain/fixture-catalog.mts';
import type { ProposedStep } from '../../../src/domain/proposal.mts';
import type { StepDefinition } from '../../../src/domain/step-definition.mts';
import { toText } from '../../../src/domain/text.mts';
import { expectVisible, runFixture, step, Then, tap, text, When } from '../../../src/dsl/index.mts';
import type { TypeDiagnostic } from '../../../src/ports/type-checker.mts';
import { memoryFileSystem } from '../../support/fakes.mts';

const FILE = '/s/proposed/llm-1.mts';
const SOURCES = [
  {
    specifier: '../dsl.mts',
    names: ['When', 'Then', 'tap', 'text', 'expectVisible', 'runFixture'],
  },
];

const proposed = (definition: string, line: string, actions: unknown): ProposedStep => ({
  pattern: line,
  definition,
  examples: [{ line, actions: JSON.stringify(actions) }],
});

const REVIEW = proposed(
  "When('review opens', () => [expectVisible(text('Review'))])",
  'When review opens',
  [{ kind: 'expectVisible', target: { kind: 'text', value: 'Review' } }],
);
const WRONG = proposed("Then('it is done', () => [tap(text('Done'))])", 'Then it is done', [
  { kind: 'back' },
]);
const TYPO = proposed("Then('typo', () => [nope()])", 'Then typo', []);
const CLASHES = proposed(
  "step('I tap {string}', (label) => [tap(text(label))])",
  'When I tap "Send"',
  [],
);

type Setup = {
  readonly errors?: (module: string) => TypeDiagnostic[];
  readonly loaded?: readonly StepDefinition[];
  readonly live?: readonly StepDefinition[];
  readonly fixtures?: FixtureCatalog;
};

const run = async (steps: readonly ProposedStep[], setup: Setup = {}) => {
  const fs = memoryFileSystem();
  const checked: string[] = [];
  const deps: StepCheckDeps = {
    fs,
    typeChecker: {
      check: async ([file]) => {
        const written = toText(fs.files.get(file as string) ?? new Uint8Array());
        checked.push(written);
        return setup.errors?.(written) ?? [];
      },
    },
    loader: { load: async () => ({ default: 'loaded' in setup ? setup.loaded : [] }) },
    resolverFor: (definitions) =>
      libraryStepResolver({
        definitions,
        catalog: openStringCatalog(),
        fixtures: setup.fixtures ?? null,
      }),
  };
  const result = await checkSteps(
    deps,
    {
      file: FILE,
      header: ['Proposed.'],
      sources: SOURCES,
      live: setup.live ?? [],
      pendingLines: new Map([
        ['When review opens', null],
        ['Then it is done', null],
        ['Then typo', null],
        ['When I tap "Send"', 'custodial'],
      ]),
    },
    steps,
  );
  return { result, fs, checked };
};

/** A type error on the line holding `needle`, as tsc would report it. */
const errorAt = (needle: string) => (module: string) =>
  module
    .split('\n')
    .flatMap((line, index) =>
      line.includes(needle)
        ? [{ file: FILE, line: index + 1, message: "TS2304: Cannot find name 'nope'." }]
        : [],
    );

/** A step proposed to seed an account with the parameters. */
const seeded = (params: Record<string, string>) =>
  proposed(
    `When('review opens', () => [runFixture('account', ${JSON.stringify(params)})])`,
    'When review opens',
    [{ kind: 'runFixture', name: 'account', params }],
  );

/** A consumer whose only fixture is an account of a kind. */
const ACCOUNTS: FixtureCatalog = parseFixtureCatalog(
  { account: { description: 'An account.', params: { kind: 'custodial' } } },
  'catalog.mts',
);

describe('checking proposed steps', () => {
  it('rejects a step that asks for a fixture or a parameter the consumer does not have', async () => {
    const { result } = await run([seeded({ backup: 'done' })], {
      loaded: [When('review opens', () => [runFixture('account', { backup: 'done' })])],
      fixtures: ACCOUNTS,
    });
    assert.deepEqual(result.valid, []);
    assert.deepEqual(
      result.rejected.map((item) => item.reason),
      [
        'step tester: fixture not available: account takes no "backup" (it takes kind) (When review opens)',
      ],
    );
  });

  it('keeps a step that type-checks and resolves to its actions, and rejects the rest with why', async () => {
    const { result } = await run([REVIEW, TYPO, WRONG], {
      errors: errorAt('nope'),
      loaded: [
        When('review opens', () => [expectVisible(text('Review'))]),
        Then('it is done', () => [tap(text('Done'))]),
      ],
    });
    assert.deepEqual(
      result.valid.map((item) => item.step.pattern),
      ['When review opens'],
    );
    assert.deepEqual(
      result.rejected.map((item) => item.reason),
      [
        "type error: TS2304: Cannot find name 'nope'.",
        'step tester: "Then it is done" resolves to [{"kind":"tap","target":{"kind":"text","value":"Done"}}], not the proposed actions',
      ],
    );
    assert.match(
      result.module ?? '',
      /^\/\/ Proposed\.\nimport \{ When, expectVisible, text \} from '\.\.\/dsl\.mts';/,
    );
  });

  it('refuses before loading: no DSL call, no example, an example not pending, actions not in the IR', async () => {
    const { result, checked } = await run([
      { ...REVIEW, definition: 'process.exit(1)' },
      { ...REVIEW, examples: [] },
      proposed(REVIEW.definition, 'When something else', []),
      proposed(REVIEW.definition, 'When review opens', [{ kind: 'fly' }]),
      { ...REVIEW, examples: [{ line: 'When review opens', actions: 'not json' }] },
    ]);
    assert.deepEqual(
      result.rejected.map((item) => item.reason),
      [
        'the definition is not one step(…), Given(…), When(…) or Then(…) call',
        'has no example lines',
        'example "When something else" is not a pending line of the batch',
        'example "When review opens": action 1 has an unknown kind "fly"',
        result.rejected[4]?.reason,
      ],
    );
    assert.match(result.rejected[4]?.reason ?? '', /JSON/);
    assert.deepEqual(checked, []);
    assert.equal(result.module, null);
  });

  it('fails the step tester on an ambiguity with the library, a declined step and an unloadable item', async () => {
    const live = [step('I tap {string}', (label) => [tap(text(label))])].map((item) => ({
      ...item,
      source: 'live.mts',
    }));
    const { result, fs } = await run([CLASHES, REVIEW, WRONG], {
      live,
      loaded: [
        step('I tap {string}', (label) => [tap(text(label))]),
        When('review opens', () => null),
      ],
    });
    assert.deepEqual(result.valid, []);
    assert.match(result.rejected[0]?.reason ?? '', /^step tester: .*matches both/);
    assert.match(
      result.rejected[1]?.reason ?? '',
      /^step tester: .* has no plan for: When review opens/,
    );
    assert.match(result.rejected[2]?.reason ?? '', /^step tester: .*item 1 is not a step/);
    assert.equal(fs.files.has(FILE), false);
  });

  it('rejects every step on a type error no definition holds, and a module that exports no list', async () => {
    const broken = await run([REVIEW], {
      errors: (module) =>
        module.includes('export') ? [{ file: FILE, line: 1, message: 'TS1: header' }] : [],
    });
    assert.deepEqual(
      broken.result.rejected.map((item) => item.reason),
      ['type error: TS1: header'],
    );
    const elsewhere = await run([REVIEW], {
      errors: () => [{ file: '/other.mts', line: 5, message: 'TS2: elsewhere' }],
    });
    assert.match(
      elsewhere.result.rejected[0]?.reason ?? '',
      /^step tester: .*item 1 is not a step/,
    );
    const nothing = await run([REVIEW], { loaded: undefined });
    assert.match(nothing.result.rejected[0]?.reason ?? '', /^step tester: .*item 1 is not a step/);
  });
});

const tapping = (value: string) =>
  JSON.stringify([{ kind: 'tap', target: { kind: 'text', value } }]);

describe('checking proposed overrides', () => {
  const target = {
    scenarios: new Map([
      ['send-001--pay', 'sha256:abc'],
      ['send-002--pay', 'sha256:def'],
    ]),
    existing: new Set(['send-002--pay.yaml']),
    catalog: i18nStringCatalog({ send: 'Send' }),
  };

  it('keeps an override of a pending scenario of the batch, with the scenario hash', () => {
    const { valid, rejected } = checkOverrides(target, [
      { scenario: 'send-001--pay', requires: ['physical-device:camera'], actions: tapping('Send') },
    ]);
    assert.deepEqual(rejected, []);
    assert.deepEqual(valid, [
      {
        file: 'send-001--pay.yaml',
        hash: 'sha256:abc',
        actions: [{ kind: 'tap', target: { kind: 'text', value: 'Send' } }],
        requirements: [{ kind: 'physical-device:camera', reason: 'override send-001--pay.yaml' }],
      },
    ]);
  });

  it('rejects an unknown scenario, an existing override, a bad requirement and unknown text', () => {
    const { valid, rejected } = checkOverrides(target, [
      { scenario: 'send-009--x', requires: [], actions: tapping('Send') },
      { scenario: 'send-002--pay', requires: [], actions: tapping('Send') },
      { scenario: 'send-001--pay', requires: ['camera'], actions: tapping('Send') },
      { scenario: 'send-001--pay', requires: [], actions: tapping('Pay later') },
    ]);
    assert.deepEqual(valid, []);
    assert.deepEqual(
      rejected.map((item) => item.reason),
      [
        'names no pending scenario of the batch',
        'send-002--pay.yaml exists already',
        'send-001--pay.yaml: "camera" is not a requirement (<physical-device|backend|credentials|platform>:<name>)',
        'text not in app: Pay later',
      ],
    );
  });

  it('rejects an override that asks for a fixture the consumer does not have', () => {
    const { rejected } = checkOverrides({ ...target, fixtures: ACCOUNTS }, [
      {
        scenario: 'send-001--pay',
        requires: [],
        actions: JSON.stringify([{ kind: 'runFixture', name: 'card', params: {} }]),
      },
    ]);
    assert.deepEqual(
      rejected.map((item) => item.reason),
      ['asks for no fixture "card" (there are account)'],
    );
  });
});
