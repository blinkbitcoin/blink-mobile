import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { openStringCatalog } from '../../../src/adapters/i18n-string-catalog.mts';
import { jsonAppMap } from '../../../src/adapters/json-app-map.mts';
import {
  effectiveKeywords,
  libraryStepResolver,
} from '../../../src/adapters/library-step-resolver.mts';
import { StoryContractError } from '../../../src/domain/errors.mts';
import type { StepDefinition } from '../../../src/domain/step-definition.mts';
import { type Step, scenarioHash } from '../../../src/domain/story.mts';
import {
  a11y,
  device,
  expectVisible,
  fixture,
  Given,
  step,
  Then,
  tap,
  text,
  type,
  When,
} from '../../../src/dsl/index.mts';
import { APP_MAP } from '../../support/app-map.mts';

const sourced = (source: string, ...definitions: StepDefinition[]) =>
  definitions.map((definition) => ({ ...definition, source }));

const resolve = (
  definitions: readonly StepDefinition[],
  steps: readonly Step[],
  has: (value: string) => boolean = () => true,
) =>
  libraryStepResolver({
    definitions,
    catalog: { has, matches: (pattern) => has(pattern.source), strings: () => [] },
  }).resolve({
    storyId: 'send-001',
    slug: 's',
    namespace: null,
    scenario: { name: 'S', steps, hash: scenarioHash('S', steps) },
  });

const LIBRARY = sourced(
  'steps.mts',
  step('I tap {string}', (label) => [tap(text(label))], { requires: [device('camera')] }),
  When('I type {string}', (value) => [type(value)]),
  Then('I see {string}', (label) => [expectVisible(text(label))]),
  Given('I am on {string}', (screen) => (screen === 'Home' ? [tap(a11y('Home'))] : null)),
  Given('I am logged in', () => [], { fixtures: [fixture('account', { kind: 'custodial' })] }),
  step('I wait {int} seconds', (seconds) => [{ kind: 'wait', ms: Number(seconds) * 1000 }]),
  step('I read the note', (context) =>
    context.argument?.kind === 'docString' ? [type(context.argument.content)] : [],
  ),
);

describe('effectiveKeywords', () => {
  it('lets And, But and * continue the keyword before, Given at the start', () => {
    const steps = ['And', 'When', 'And', 'But', 'Then', '*', 'Given'].map((keyword) => ({
      keyword,
      text: 'x',
    }));
    assert.deepEqual(effectiveKeywords(steps), [
      'Given',
      'When',
      'When',
      'When',
      'Then',
      'Then',
      'Given',
    ]);
  });
});

describe('LibraryStepResolver', () => {
  it('resolves every step, with fixtures first and requirements named by step', async () => {
    const resolution = await resolve(LIBRARY, [
      { keyword: 'Given', text: 'I am logged in' },
      { keyword: 'And', text: 'I am on "Home"' },
      { keyword: 'When', text: 'I tap "Send"' },
      { keyword: 'And', text: 'I wait 2 seconds' },
      { keyword: 'Then', text: 'I see "Sent"' },
    ]);
    assert.deepEqual(resolution, {
      kind: 'resolved',
      actions: [
        { kind: 'runFixture', name: 'account', params: { kind: 'custodial' } },
        tap(a11y('Home')),
        tap(text('Send')),
        { kind: 'wait', ms: 2000 },
        expectVisible(text('Sent')),
      ],
      requirements: [{ kind: 'physical-device:camera', reason: 'When I tap "Send"' }],
      by: 'library',
    });
  });

  it('matches a keyword-scoped definition only under its keyword, And and But included', async () => {
    const resolution = await resolve(LIBRARY, [
      { keyword: 'Then', text: 'I see "a"' },
      { keyword: 'But', text: 'I type "b"' },
    ]);
    assert.deepEqual(resolution, {
      kind: 'pending',
      steps: [{ step: 'Then I type "b"', kind: 'unmatched', detail: '' }],
    });
  });

  it('passes the step argument to the builder', async () => {
    const argument = { kind: 'docString' as const, content: 'Lunch', mediaType: null };
    const resolution = await resolve(LIBRARY, [
      { keyword: 'When', text: 'I read the note', argument },
    ]);
    assert.equal(resolution.kind, 'resolved');
    assert.deepEqual(resolution.kind === 'resolved' && resolution.actions, [type('Lunch')]);
    assert.deepEqual(await resolve(LIBRARY, [{ keyword: 'When', text: 'I read the note' }]), {
      kind: 'resolved',
      actions: [],
      requirements: [],
      by: 'library',
    });
  });

  it('leaves every unmatched, declined or unknown-text step pending', async () => {
    const resolution = await resolve(
      LIBRARY,
      [
        { keyword: 'Given', text: 'I am on "Nowhere"' },
        { keyword: 'When', text: 'I fly' },
        { keyword: 'Then', text: 'I see "maria"' },
        { keyword: 'Then', text: 'I see "Sent"' },
      ],
      (value) => value !== 'maria',
    );
    assert.deepEqual(resolution, {
      kind: 'pending',
      steps: [
        {
          step: 'Given I am on "Nowhere"',
          kind: 'declined',
          detail: "'I am on {string}' (steps.mts)",
        },
        { step: 'When I fly', kind: 'unmatched', detail: '' },
        { step: 'Then I see "maria"', kind: 'unknown-text', detail: 'maria' },
      ],
    });
  });

  it("reaches a screen through the app map, with what its path needs, or declines on the map's reason", async () => {
    const definitions = sourced(
      'nav.mts',
      Given('I am on {string}', (screen, { navigateTo }) => navigateTo(screen)),
      When('I open Settings', ({ navigateTo }) => navigateTo('Settings')),
      When('I glance at {string}', (screen, { navigateTo }) => {
        navigateTo(screen);
        return [];
      }),
    );
    const resolver = libraryStepResolver({
      definitions,
      catalog: openStringCatalog(),
      appMap: jsonAppMap(APP_MAP),
    });
    const run = (...steps: Step[]) =>
      resolver.resolve({
        storyId: 'card-001',
        slug: 's',
        namespace: null,
        scenario: { name: 'S', steps, hash: scenarioHash('S', steps) },
      });
    const limits = await run({ keyword: 'Given', text: 'I am on "Card limits"' });
    assert.equal(limits.kind, 'resolved');
    assert.deepEqual(limits.kind === 'resolved' && limits.actions.slice(0, 2), [
      tap(a11y('Home')),
      tap(text('Card')),
    ]);
    assert.deepEqual(limits.kind === 'resolved' && limits.requirements, [
      { kind: 'backend:card', reason: 'Given I am on "Card limits"' },
    ]);
    const settings = await run({ keyword: 'When', text: 'I open Settings' });
    assert.deepEqual(settings.kind === 'resolved' && settings.actions, [
      tap(a11y('Home')),
      tap(a11y('Settings')),
      expectVisible(text('Settings')),
    ]);
    assert.deepEqual(
      await run(
        { keyword: 'Given', text: 'I am on "Card fees"' },
        { keyword: 'When', text: 'I glance at "Nowhere"' },
      ),
      {
        kind: 'pending',
        steps: [
          {
            step: 'Given I am on "Card fees"',
            kind: 'unknown-screen',
            detail: 'screen not in the app map: "Card fees"',
          },
        ],
      },
    );
    const unmapped = await resolve(definitions, [{ keyword: 'When', text: 'I open Settings' }]);
    assert.equal(unmapped.kind === 'pending' && unmapped.steps[0]?.kind, 'unknown-screen');
  });

  it('fails on a step two definitions match at the same priority, naming both', async () => {
    const library = [
      ...LIBRARY,
      ...sourced(
        'more.mts',
        step('I tap {string}', (label) => [tap(a11y(label))]),
      ),
    ];
    await assert.rejects(
      resolve(library, [{ keyword: 'When', text: 'I tap "Send"' }]),
      (error: unknown) =>
        error instanceof StoryContractError &&
        error.code === 'ambiguous-step' &&
        error.message ===
          `send-001: "When I tap "Send"" matches both 'I tap {string}' (steps.mts) and 'I tap {string}' (more.mts), at priority 0; give one a higher priority`,
    );
  });

  it('lets the higher priority win a tie', async () => {
    const library = [
      ...LIBRARY,
      ...sourced(
        'more.mts',
        step('I tap {string}', (label) => [tap(a11y(label))], { priority: 1 }),
      ),
    ];
    const resolution = await resolve(library, [{ keyword: 'When', text: 'I tap "Send"' }]);
    assert.deepEqual(resolution.kind === 'resolved' && resolution.actions, [tap(a11y('Send'))]);
  });

  it('fails on an expression Cucumber cannot read, naming its module', () => {
    assert.throws(
      () =>
        libraryStepResolver({
          definitions: sourced(
            'bad.mts',
            step('I tap {unknown}', () => []),
          ),
          catalog: openStringCatalog(),
        }),
      (error: unknown) =>
        error instanceof StoryContractError &&
        error.code === 'invalid-step-library' &&
        error.message.startsWith("bad.mts: 'I tap {unknown}': "),
    );
  });
});
