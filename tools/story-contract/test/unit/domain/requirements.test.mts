import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { StoryContractError } from '../../../src/domain/errors.mts';
import {
  categoryOf,
  isRequirementKind,
  nameOf,
  requirementKind,
  uniqueRequirements,
} from '../../../src/domain/requirements.mts';

describe('requirements', () => {
  it('knows the four categories and a slug name', () => {
    for (const kind of [
      'physical-device:camera',
      'backend:card',
      'credentials:breez',
      'platform:android',
    ])
      assert.ok(isRequirementKind(kind), kind);
    for (const kind of ['camera', 'device:camera', 'backend:', 'backend:Card', 7])
      assert.ok(!isRequirementKind(kind), String(kind));
  });

  it('types a kind, or fails naming where it came from', () => {
    assert.equal(requirementKind('backend:card', 'x'), 'backend:card');
    assert.throws(
      () => requirementKind('nope', 'steps/a.mts'),
      (error: unknown) =>
        error instanceof StoryContractError &&
        error.code === 'config' &&
        error.message.startsWith('steps/a.mts: "nope" is not a requirement'),
    );
  });

  it('splits a kind into its category and name', () => {
    assert.equal(categoryOf('physical-device:nfc'), 'physical-device');
    assert.equal(nameOf('physical-device:nfc'), 'nfc');
  });

  it('keeps each kind once, with its first reason', () => {
    assert.deepEqual(
      uniqueRequirements([
        { kind: 'backend:card', reason: 'a' },
        { kind: 'credentials:breez', reason: 'b' },
        { kind: 'backend:card', reason: 'c' },
      ]),
      [
        { kind: 'backend:card', reason: 'a' },
        { kind: 'credentials:breez', reason: 'b' },
      ],
    );
  });
});
