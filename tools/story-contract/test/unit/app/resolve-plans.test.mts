import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { gherkinParser } from '../../../src/adapters/gherkin-parser.mts';
import { readStories } from '../../../src/app/read-stories.mts';
import { plansOf, resolvePlans } from '../../../src/app/resolve-plans.mts';
import type { ScenarioOutcome } from '../../../src/domain/report.mts';
import { ABSTAIN, type Resolution } from '../../../src/domain/resolution.mts';
import { a11y, launch, runFixture, tap } from '../../../src/dsl/index.mts';
import { fixtureResolveDeps, writeImportedStories } from '../../support/contract.mts';
import { memoryFileSystem } from '../../support/fakes.mts';

const stories = async () => {
  const fs = memoryFileSystem();
  await writeImportedStories(fs, '/s');
  return readStories({ fs, features: gherkinParser() }, '/s');
};

const byFlow = (outcomes: readonly ScenarioOutcome[], storyId: string) =>
  outcomes.find((outcome) => outcome.storyId === storyId);

describe('resolvePlans', () => {
  it('gives every scenario an outcome, in order', async () => {
    const all = await stories();
    const outcomes = await resolvePlans(fixtureResolveDeps(), all);
    assert.equal(
      outcomes.length,
      all.reduce((total, story) => total + story.scenarios.length, 0),
    );
  });

  it('gives a scenario that breaks the rules for stories no plan, saying why', async () => {
    const outcomes = await resolvePlans(
      fixtureResolveDeps({
        invalid: (scenario) => (scenario.name === 'S1' ? null : 'no Background'),
      }),
      await stories(),
    );
    const invalid = outcomes.filter((outcome) => outcome.status.kind === 'invalid');
    assert.ok(invalid.length > 0);
    assert.deepEqual(
      { ...invalid[0], storyId: '', area: '', scenario: '', slug: '', classifiedBy: null },
      {
        storyId: '',
        area: '',
        namespace: null,
        classifiedBy: null,
        scenario: '',
        slug: '',
        fixture: null,
        status: { kind: 'invalid', reason: 'no Background' },
        plan: null,
        pending: [],
        by: null,
        stale: null,
      },
    );
  });

  it('plans a resolved scenario from a clean launch, ready when nothing holds it', async () => {
    const outcome = byFlow(
      await resolvePlans(fixtureResolveDeps(), await stories()),
      'settings-044',
    );
    assert.equal(outcome?.status.kind, 'ready');
    assert.equal(outcome?.by, 'library');
    assert.deepEqual(outcome?.plan?.actions.slice(0, 4), [
      launch(),
      runFixture('account', { level: '0' }),
      tap(a11y('Home')),
      tap(a11y('Settings')),
    ]);
    assert.equal(outcome?.plan?.slug, 'a-trial-account-has-no-login-methods-group');
  });

  it("holds a scenario by its steps' requirements: device-only, blocked", async () => {
    const outcomes = await resolvePlans(fixtureResolveDeps(), await stories());
    assert.deepEqual(byFlow(outcomes, 'security-001')?.status, {
      kind: 'device-only',
      reason: 'needs physical-device:biometrics',
    });
    assert.deepEqual(byFlow(outcomes, 'receive-028')?.status, {
      kind: 'blocked',
      reason: 'needs backend:lightning',
    });
  });

  it('adds what no_shots.json says a story needs', async () => {
    const all = await stories();
    const plan: Resolution = {
      kind: 'resolved',
      actions: [launch({ clearState: false })],
      requirements: [],
      by: 'x',
    };
    const outcomes = await resolvePlans(
      fixtureResolveDeps({ resolver: { resolve: async () => plan } }),
      all,
    );
    const card = byFlow(outcomes, 'card-049');
    assert.deepEqual(card?.status, { kind: 'blocked', reason: 'needs backend:investments' });
    assert.deepEqual(card?.plan?.requirements, [
      { kind: 'backend:investments', reason: 'no_shots.json mentions "investment flow"' },
    ]);
    assert.deepEqual(card?.plan?.actions, [launch({ clearState: false })]);
  });

  it('leaves a scenario pending with the first reason and a count, or none when all abstain', async () => {
    const outcomes = await resolvePlans(fixtureResolveDeps(), await stories());
    const home = byFlow(outcomes, 'home-001');
    assert.equal(home?.plan, null);
    assert.equal(home?.by, null);
    assert.match(
      home?.status.reason ?? '',
      /^no step matches: Given I am logged into .* \(and 1 more\)$/,
    );
    const one = outcomes.find((outcome) => outcome.pending.length === 1);
    assert.doesNotMatch(one?.status.reason ?? '', /more\)$/);
    const abstaining = await resolvePlans(
      fixtureResolveDeps({ resolver: { resolve: async () => ABSTAIN } }),
      await stories(),
    );
    assert.deepEqual(abstaining[0]?.status, {
      kind: 'pending',
      reason: 'no resolver has a plan for it',
    });
    assert.deepEqual(plansOf(abstaining), []);
  });
});
