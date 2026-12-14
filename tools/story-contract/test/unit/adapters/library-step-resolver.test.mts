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

  it('navigates only while the app is still where the launch left it, Background steps included', async () => {
    const seen: boolean[] = [];
    const definitions = sourced(
      'nav.mts',
      Given('I am logged in', () => [], { fixtures: [fixture('account', { kind: 'custodial' })] }),
      Given('I am on {string}', (screen, { navigateTo }) => navigateTo(screen)),
      step('I open the app', () => [{ kind: 'launch', clearState: false }]),
      step('I tap {string}', (label) => [tap(text(label))]),
      step('I see {string}', (label, context) => {
        seen.push((context as { atStart: boolean }).atStart);
        return [expectVisible(text(label))];
      }),
      When('I open {string}', (label, { navigateTo }) => navigateTo(label) ?? [tap(text(label))]),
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
        scenario: { name: 'S', steps, hash: scenarioHash('S', steps), background: 1 },
      });
    // A fixture and a check leave the app at the start, so the path still holds.
    const first = await run(
      { keyword: 'Given', text: 'I am logged in' },
      { keyword: 'Then', text: 'I see "Home"' },
      { keyword: 'When', text: 'I open "Settings"' },
    );
    assert.deepEqual(first.kind === 'resolved' && first.actions.slice(-2), [
      tap(a11y('Settings')),
      expectVisible(text('Settings')),
    ]);
    // Once a step has tapped, a path from the start would undo it: the step taps instead, and
    // one that can only navigate stays pending, saying why.
    const later = await run(
      { keyword: 'Given', text: 'I tap "Send"' },
      { keyword: 'When', text: 'I open "Settings"' },
    );
    assert.deepEqual(later.kind === 'resolved' && later.actions, [
      tap(text('Send')),
      tap(text('Settings')),
    ]);
    assert.deepEqual(
      await run(
        { keyword: 'Given', text: 'I tap "Send"' },
        { keyword: 'Given', text: 'I am on "Settings"' },
      ),
      {
        kind: 'pending',
        steps: [
          {
            step: 'Given I am on "Settings"',
            kind: 'mid-scenario',
            detail:
              'a path starts where a launch leaves the app, but an earlier step has already moved it',
          },
        ],
      },
    );
    // A launch puts the app back at the start; a pending step is taken not to move it.
    const relaunched = await run(
      { keyword: 'Given', text: 'I tap "Send"' },
      { keyword: 'When', text: 'I open the app' },
      { keyword: 'Then', text: 'I see "Home"' },
      { keyword: 'Given', text: 'I do something unknown' },
      { keyword: 'Then', text: 'I see "Home"' },
    );
    assert.equal(relaunched.kind, 'pending');
    assert.deepEqual(seen.slice(-2), [true, true]);
  });

  it('holds an absence check to something on the screen seen to show first', async () => {
    const definitions = sourced(
      'checks.mts',
      step('I tap {string}', (label) => [tap(text(label))]),
      step('I see {string}', (label) => [expectVisible(text(label))]),
      step('I see no {string}', (label) => [{ kind: 'expectNotVisible', target: text(label) }]),
    );
    const proven = await resolve(definitions, [
      { keyword: 'When', text: 'I tap "Map"' },
      { keyword: 'Then', text: 'I see "Search"' },
      { keyword: 'And', text: 'I see no "Add to map"' },
    ]);
    assert.equal(proven.kind, 'resolved');
    assert.deepEqual(
      await resolve(definitions, [
        { keyword: 'When', text: 'I tap "Map"' },
        { keyword: 'Then', text: 'I see no "Add to map"' },
        { keyword: 'And', text: 'I see something unknown' },
      ]),
      {
        kind: 'pending',
        steps: [
          {
            step: 'Then I see no "Add to map"',
            kind: 'unproven-absence',
            detail:
              'it checks that something is absent before anything on the screen was seen to show, so a screen still drawing would pass it: reach the screen by the app map (its landmark) or check what is on it first',
          },
          { step: 'Then I see something unknown', kind: 'unmatched', detail: '' },
        ],
      },
    );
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

  it('lets a step builder declare requirements based on namespace', async () => {
    const library = sourced(
      'ns.mts',
      When('I tap Transfer', ({ namespace, require }) => {
        if (namespace === 'non-custodial') require(device('wallet'));
        return [tap(text('Transfer'))];
      }),
    );
    const resolver = libraryStepResolver({ definitions: library, catalog: openStringCatalog() });
    const steps: readonly Step[] = [{ keyword: 'When', text: 'I tap Transfer' }];
    const scenario = { name: 'S', steps, hash: scenarioHash('S', steps) };
    const custodial = await resolver.resolve({
      storyId: 'home-001',
      slug: 's',
      namespace: 'custodial',
      scenario,
    });
    const nonCustodial = await resolver.resolve({
      storyId: 'home-001',
      slug: 's',
      namespace: 'non-custodial',
      scenario,
    });
    assert.deepEqual(custodial.kind === 'resolved' && custodial.requirements, []);
    assert.deepEqual(nonCustodial.kind === 'resolved' && nonCustodial.requirements, [
      { kind: 'physical-device:wallet', reason: 'When I tap Transfer' },
    ]);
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
