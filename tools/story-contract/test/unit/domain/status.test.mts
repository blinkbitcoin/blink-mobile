import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { RequirementKind } from '../../../src/domain/requirements.mts';
import { resolvedStatus } from '../../../src/domain/status.mts';

const needs = (...kinds: RequirementKind[]) => kinds.map((kind) => ({ kind, reason: 'r' }));

describe('resolvedStatus', () => {
  it('is ready with nothing held, or a requirement for this platform', () => {
    assert.deepEqual(resolvedStatus([], 'android'), { kind: 'ready', reason: '' });
    assert.deepEqual(resolvedStatus(needs('platform:android'), 'android').kind, 'ready');
  });

  it('is device-only for a physical device', () => {
    assert.deepEqual(resolvedStatus(needs('physical-device:camera'), 'android'), {
      kind: 'device-only',
      reason: 'needs physical-device:camera',
    });
  });

  it('is blocked by a backend, credentials or another platform, which wins over a device', () => {
    assert.deepEqual(
      resolvedStatus(
        needs('physical-device:nfc', 'backend:card', 'credentials:breez', 'platform:ios'),
        'android',
      ),
      { kind: 'blocked', reason: 'needs backend:card, credentials:breez, platform:ios' },
    );
  });

  it('holds nothing for a requirement the setup has', () => {
    const available = new Set(['credentials:breez']);
    assert.deepEqual(resolvedStatus(needs('credentials:breez'), 'android', available), {
      kind: 'ready',
      reason: '',
    });
    assert.deepEqual(
      resolvedStatus(needs('credentials:breez', 'backend:card'), 'android', available),
      {
        kind: 'blocked',
        reason: 'needs backend:card',
      },
    );
  });
});
