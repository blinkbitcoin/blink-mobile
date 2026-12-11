import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { runFlows } from '../../../src/app/run-flows.mts';
import type { ExecutionPlan } from '../../../src/domain/ir.mts';
import type { RunPick } from '../../../src/domain/run.mts';
import type { FlowFile } from '../../../src/ports/flow-runner.mts';
import { outcome } from '../../support/builders.mts';

const plan = (storyId: string): ExecutionPlan => ({
  storyId,
  area: 'send',
  namespace: null,
  scenario: 'Pay',
  slug: 'pay',
  fixture: null,
  scenarioHash: 'h',
  actions: [],
  requirements: [],
});

const OUTCOMES = [
  outcome({ storyId: 'send-001', plan: plan('send-001') }),
  outcome({ storyId: 'send-002', plan: plan('send-002') }),
  outcome({
    storyId: 'send-003',
    status: { kind: 'device-only', reason: '' },
    plan: plan('send-003'),
  }),
];

describe('runFlows', () => {
  it('announces the pick, runs each flow from its file and answers green or red', async () => {
    const ran: FlowFile[][] = [];
    const announced: RunPick[] = [];
    const result = await runFlows(
      {
        probe: { hasPhysicalDevice: async () => false },
        runner: {
          run: async (flows) => {
            ran.push([...flows]);
            return new Map([['send-001--pay', { passed: true, message: '' }]]);
          },
        },
        announce: (pick) => announced.push(pick),
      },
      OUTCOMES,
      (item) => `/flows/${item.storyId}.yaml`,
    );
    assert.deepEqual(ran, [
      [
        { name: 'send-001--pay', file: '/flows/send-001.yaml' },
        { name: 'send-002--pay', file: '/flows/send-002.yaml' },
      ],
    ]);
    assert.equal(announced[0], result.pick);
    assert.deepEqual(
      result.rows.map((row) => [row.variant.name, row.status.kind]),
      [
        ['send-001--pay', 'green'],
        ['send-002--pay', 'red'],
      ],
    );
    assert.deepEqual(
      result.pick.deviceSkipped.map((item) => item.storyId),
      ['send-003'],
    );
  });

  it('never starts the runner when nothing can run', async () => {
    const result = await runFlows(
      {
        probe: { hasPhysicalDevice: async () => false },
        runner: {
          run: async () => {
            throw new Error('ran');
          },
        },
        announce: () => {},
      },
      [outcome({ status: { kind: 'pending', reason: '' } })],
      () => '',
    );
    assert.deepEqual(result.rows, []);
    assert.deepEqual(result.pick.held, { pending: 1 });
  });
});
