import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { StoryContractError } from '../../../src/domain/errors.mts';
import { parseOverride } from '../../../src/domain/override.mts';

const FILE = 'send-001--pay.yaml';
const HASH = `sha256:${'a'.repeat(64)}`;
const TAP = { kind: 'tap', target: { kind: 'text', value: 'Send' } };

const invalid = (fragment: string) => (error: unknown) =>
  error instanceof StoryContractError &&
  error.code === 'invalid-override' &&
  error.message.startsWith(`${FILE}: `) &&
  error.message.includes(fragment);

describe('parseOverride', () => {
  it('reads the hash, the actions and the requirements', () => {
    assert.deepEqual(
      parseOverride(FILE, { hash: HASH, requires: ['physical-device:camera'], actions: [TAP] }),
      {
        file: FILE,
        hash: HASH,
        actions: [TAP],
        requirements: [{ kind: 'physical-device:camera', reason: `override ${FILE}` }],
      },
    );
    assert.deepEqual(parseOverride(FILE, { hash: HASH, actions: [TAP] }).requirements, []);
  });

  it('fails naming the file and what is wrong', () => {
    const cases: [unknown, string][] = [
      [null, 'expected a mapping'],
      [[TAP], 'expected a mapping'],
      [{ actions: [TAP] }, 'needs the scenario hash'],
      [{ hash: 'md5:x', actions: [TAP] }, 'needs the scenario hash'],
      [{ hash: HASH }, 'needs at least one action'],
      [{ hash: HASH, actions: TAP }, 'actions must be a list'],
      [{ hash: HASH, actions: ['tap'] }, 'action 1 must be a mapping'],
      [{ hash: HASH, actions: [{ kind: 'teleport' }] }, 'action 1 has an unknown kind "teleport"'],
      [{ hash: HASH, actions: [TAP, { kind: 'type', text: 'x' }] }, 'action 2 (type) needs target'],
      [{ hash: HASH, actions: [TAP], requires: 'backend:card' }, 'requires must be a list'],
    ];
    for (const [raw, fragment] of cases)
      assert.throws(() => parseOverride(FILE, raw), invalid(fragment), fragment);
    assert.throws(
      () => parseOverride(FILE, { hash: HASH, actions: [TAP], requires: ['camera'] }),
      (error: unknown) => error instanceof StoryContractError && error.code === 'config',
    );
  });
});
