import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ExecutionPlan } from '../../../src/domain/ir.mts';
import { deviceWarning, pickRunnable, runStatus } from '../../../src/domain/run.mts';
import type { Status } from '../../../src/domain/status.mts';
import { outcome } from '../../support/builders.mts';

const plan = (requirements: ExecutionPlan['requirements'] = []): ExecutionPlan => ({
  storyId: 'send-001',
  area: 'send',
  namespace: 'custodial',
  scenario: 'Pay',
  slug: 'pay',
  fixture: null,
  scenarioHash: 'h',
  actions: [],
  requirements,
});

const CAMERA = { kind: 'physical-device:camera', reason: 'scan' } as const;
const NFC = { kind: 'physical-device:nfc', reason: 'tap' } as const;

const variant = (
  storyId: string,
  kind: Status['kind'],
  requirements = [] as ExecutionPlan['requirements'],
) =>
  outcome({
    storyId,
    namespace: 'custodial',
    status: { kind, reason: '' },
    plan: kind === 'pending' ? null : { ...plan(requirements), storyId },
  });

const OUTCOMES = [
  variant('send-001', 'ready'),
  variant('send-002', 'device-only', [CAMERA, NFC]),
  variant('send-003', 'device-only', [CAMERA]),
  variant('send-004', 'blocked'),
  variant('send-005', 'pending'),
  variant('send-006', 'pending'),
];

describe('pickRunnable', () => {
  it('runs the ready variants and skips the device-only ones with no device attached', () => {
    const pick = pickRunnable(OUTCOMES, false);
    assert.deepEqual(
      pick.run.map((item) => item.name),
      ['custodial/send-001--pay'],
    );
    assert.equal(pick.run[0]?.plan, OUTCOMES[0]?.plan);
    assert.deepEqual(
      pick.deviceSkipped.map((item) => item.storyId),
      ['send-002', 'send-003'],
    );
    assert.deepEqual(pick.held, { blocked: 1, pending: 2 });
  });

  it('runs the device-only variants too when a physical device is attached', () => {
    const pick = pickRunnable(OUTCOMES, true);
    assert.deepEqual(
      pick.run.map((item) => item.outcome.storyId),
      ['send-001', 'send-002', 'send-003'],
    );
    assert.deepEqual(pick.deviceSkipped, []);
  });
});

describe('deviceWarning', () => {
  it('says how many were skipped, for which devices, and that they never count as green', () => {
    assert.equal(
      deviceWarning(pickRunnable(OUTCOMES, false).deviceSkipped),
      'WARNING: 2 device-only variant(s) skipped, no physical device attached ' +
        '(physical-device:camera 2, physical-device:nfc 1); they never count as green: ' +
        'custodial/send-002--pay, custodial/send-003--pay',
    );
    assert.equal(
      deviceWarning([outcome({ status: { kind: 'device-only', reason: '' } })]),
      'WARNING: 1 device-only variant(s) skipped, no physical device attached (); they never count as green: send-001--pay',
    );
  });

  it('says nothing when none were skipped', () => {
    assert.equal(deviceWarning([]), null);
  });
});

describe('runStatus', () => {
  it('is green for a pass, red with the message for a failure, red for no verdict', () => {
    assert.deepEqual(runStatus({ passed: true, message: '', infrastructure: false }), {
      kind: 'green',
      reason: '',
    });
    assert.deepEqual(runStatus({ passed: false, message: 'not visible', infrastructure: false }), {
      kind: 'red',
      reason: 'not visible',
    });
    assert.deepEqual(runStatus(undefined), {
      kind: 'red',
      reason: 'the runner reported nothing for this flow',
    });
  });
});
