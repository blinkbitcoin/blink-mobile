import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { noShotRequirements } from '../../../src/domain/no-shot-rules.mts';

describe('noShotRequirements', () => {
  const rules = [
    { match: 'breez_api_key', requires: 'credentials:breez' as const },
    { match: 'Android-only', requires: 'platform:android' as const },
  ];

  it('maps every rule whose text the reason contains, in any case', () => {
    assert.deepEqual(
      noShotRequirements({ kind: 'failed', reason: 'No BREEZ_API_KEY in this build' }, rules),
      [{ kind: 'credentials:breez', reason: 'no_shots.json mentions "breez_api_key"' }],
    );
  });

  it('gives nothing without a reason or a matching rule', () => {
    assert.deepEqual(noShotRequirements(null, rules), []);
    assert.deepEqual(noShotRequirements({ kind: 'none', reason: 'not yet' }, rules), []);
  });
});
