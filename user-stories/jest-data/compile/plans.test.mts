import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { type Plan, plansOf, readPlans } from './plans.mts';

type Prepared = Parameters<typeof plansOf>[0];

const outcome = (storyId: string, needs: readonly string[] | null) => ({
  storyId,
  scenario: 'Pay',
  plan: needs && { storyId, requirements: needs.map((kind) => ({ kind, reason: 'why' })) },
});
const prepared = (...outcomes: ReturnType<typeof outcome>[]): Prepared =>
  ({
    outcomes,
    contract: {
      platform: 'android',
      available: new Set(['backend:card']),
      fixtureFlows: { account: 'account.yaml' },
    },
  }) as unknown as Prepared;

describe('plansOf', () => {
  const stories = prepared(
    outcome('send-001', []),
    outcome('send-002', ['backend:card']),
    outcome('send-003', ['backend:bundled-js']),
    outcome('send-004', ['physical-device:nfc']),
  );
  const statuses = (plans: readonly Plan[]): string[][] =>
    plans.map(({ storyId, status }) => [storyId, status.kind, status.reason]);

  it("holds back what neither the setup nor this adapter has, by story-contract's own rule", () => {
    assert.deepEqual(statuses(plansOf(stories, []).plans), [
      ['send-001', 'ready', ''],
      ['send-002', 'ready', ''],
      ['send-003', 'blocked', 'needs backend:bundled-js'],
      ['send-004', 'device-only', 'needs physical-device:nfc'],
    ]);
  });

  it('frees a story that needs what this adapter has besides', () => {
    const [, , third] = plansOf(stories, ['backend:bundled-js']).plans;
    assert.deepEqual(third?.status, { kind: 'ready', reason: '' });
  });

  it('holds back no story for the phone it is about: this adapter is both', () => {
    const { plans } = plansOf(
      prepared(
        outcome('send-005', ['platform:android']),
        outcome('send-006', ['platform:ios']),
        outcome('send-007', ['platform:ios', 'backend:bundled-js']),
      ),
      [],
    );
    assert.deepEqual(statuses(plans), [
      ['send-005', 'ready', ''],
      ['send-006', 'ready', ''],
      ['send-007', 'blocked', 'needs backend:bundled-js'],
    ]);
    assert.deepEqual(
      plans[1]?.requirements.map(({ kind }) => kind),
      ['platform:ios'],
    );
  });

  it('names the scenarios with no plan, which would otherwise go missing unseen', () => {
    const read = plansOf(prepared(outcome('send-001', []), outcome('send-009', null)), []);
    assert.deepEqual(read.pending, ['send-009: Pay']);
    assert.equal(read.plans.length, 1);
  });

  it("passes on the configuration's fixture flows", () => {
    assert.deepEqual(plansOf(stories, []).fixtureFlows, { account: 'account.yaml' });
  });
});

describe('readPlans', () => {
  it("reads the app's own stories, every scenario with a plan", async () => {
    const { plans, pending, fixtureFlows } = await readPlans([]);
    assert.deepEqual(pending, []);
    assert.ok(plans.length > 1000, `only ${plans.length} plans`);
    assert.ok(plans.every(({ actions }) => actions.length > 0));
    assert.match(fixtureFlows.account ?? '', /adapter\/fixtures\/account\.yaml$/);
  });
});
