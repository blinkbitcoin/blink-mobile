import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { runFlows } from '../../../src/app/run-flows.mts';
import type { ExecutionPlan } from '../../../src/domain/ir.mts';
import type { FlowVerdict, RunPick } from '../../../src/domain/run.mts';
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
  outcome({ storyId: 'send-003', plan: plan('send-003') }),
  outcome({ storyId: 'send-004', plan: plan('send-004') }),
  outcome({
    storyId: 'send-005',
    status: { kind: 'device-only', reason: '' },
    plan: plan('send-005'),
  }),
];

const PASS: FlowVerdict = { passed: true, message: '', infrastructure: false };
const ASSERT: FlowVerdict = { passed: false, message: 'Assertion is false', infrastructure: false };
const DEVICE: FlowVerdict = { passed: false, message: 'Device server died', infrastructure: true };

/** A runner answering each run from the next set of verdicts, recording the flows asked. */
const scripted = (...runs: Record<string, FlowVerdict>[]) => {
  const asked: FlowFile[][] = [];
  return {
    asked,
    run: async (flows: readonly FlowFile[]) => {
      asked.push([...flows]);
      return new Map(Object.entries(runs[asked.length - 1] ?? {}));
    },
  };
};

const preparer = () => {
  const events: string[] = [];
  return {
    events,
    prepare: async () => {
      events.push('prepare');
      return async () => {
        events.push('restore');
      };
    },
  };
};

describe('runFlows', () => {
  it('readies the device, runs each flow from its file, and puts the device back', async () => {
    const runner = scripted({
      'send-001--pay': PASS,
      'send-002--pay': ASSERT,
      'send-003--pay': PASS,
      'send-004--pay': PASS,
    });
    const device = preparer();
    const announced: RunPick[] = [];
    const result = await runFlows(
      {
        probe: { hasPhysicalDevice: async () => false },
        runner,
        preparer: device,
        announce: (pick) => announced.push(pick),
      },
      OUTCOMES,
      (item) => `/flows/${item.storyId}.yaml`,
    );
    assert.deepEqual(runner.asked[0]?.[0], { name: 'send-001--pay', file: '/flows/send-001.yaml' });
    assert.equal(runner.asked.length, 1, 'a failed assertion is never run again');
    assert.equal(announced[0], result.pick);
    assert.deepEqual(device.events, ['prepare', 'restore']);
    assert.deepEqual(
      result.rows.map((row) => [row.variant.name, row.status.kind, row.retried]),
      [
        ['send-001--pay', 'green', false],
        ['send-002--pay', 'red', false],
        ['send-003--pay', 'green', false],
        ['send-004--pay', 'green', false],
      ],
    );
    assert.deepEqual(
      result.pick.deviceSkipped.map((item) => item.storyId),
      ['send-005'],
    );
  });

  it('runs again, once, the flows the device or runner failed or never reported', async () => {
    const runner = scripted(
      { 'send-001--pay': PASS, 'send-002--pay': DEVICE, 'send-003--pay': DEVICE },
      { 'send-002--pay': PASS, 'send-003--pay': DEVICE, 'send-004--pay': ASSERT },
    );
    const result = await runFlows(
      {
        probe: { hasPhysicalDevice: async () => false },
        runner,
        preparer: preparer(),
        announce: () => {},
      },
      OUTCOMES,
      (item) => item.storyId,
    );
    assert.deepEqual(
      runner.asked[1]?.map((flow) => flow.name),
      ['send-002--pay', 'send-003--pay', 'send-004--pay'],
    );
    assert.equal(runner.asked.length, 2);
    assert.deepEqual(
      result.rows.map((row) => [row.variant.name, row.status.kind, row.status.reason, row.retried]),
      [
        ['send-001--pay', 'green', '', false],
        ['send-002--pay', 'green', '', true],
        ['send-003--pay', 'red', 'Device server died', true],
        ['send-004--pay', 'red', 'Assertion is false', true],
      ],
    );
  });

  it('puts the device back even when the runner fails', async () => {
    const device = preparer();
    await assert.rejects(
      runFlows(
        {
          probe: { hasPhysicalDevice: async () => false },
          runner: {
            run: async () => {
              throw new Error('no maestro');
            },
          },
          preparer: device,
          announce: () => {},
        },
        OUTCOMES,
        () => '',
      ),
      /no maestro/,
    );
    assert.deepEqual(device.events, ['prepare', 'restore']);
  });

  it('neither readies the device nor starts the runner when nothing can run', async () => {
    const device = preparer();
    const result = await runFlows(
      {
        probe: { hasPhysicalDevice: async () => false },
        runner: scripted(),
        preparer: device,
        announce: () => {},
      },
      [outcome({ status: { kind: 'pending', reason: '' } })],
      () => '',
    );
    assert.deepEqual(result.rows, []);
    assert.deepEqual(result.pick.held, { pending: 1 });
    assert.deepEqual(device.events, []);
  });
});
