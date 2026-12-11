import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { contentHash } from '../../../src/domain/hash.mts';
import { toBytes } from '../../../src/domain/text.mts';

describe('contentHash', () => {
  it('is a labelled sha256 that is the same for text and its bytes', () => {
    const hash = contentHash('story');
    assert.match(hash, /^sha256:[0-9a-f]{64}$/);
    assert.equal(contentHash(toBytes('story')), hash);
    assert.notEqual(contentHash('story '), hash);
  });
});
