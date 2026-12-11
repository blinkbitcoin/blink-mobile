import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  namedGroups,
  sameBytes,
  slugify,
  toBytes,
  toText,
  trimBlankLines,
} from '../../../src/domain/text.mts';

describe('text helpers', () => {
  it('round-trips UTF-8 and refuses invalid bytes', () => {
    assert.equal(toText(toBytes('Blink քարտ')), 'Blink քարտ');
    assert.throws(() => toText(new Uint8Array([0xff])), TypeError);
  });

  it('compares bytes by length and content', () => {
    assert.equal(sameBytes(toBytes('ab'), toBytes('ab')), true);
    assert.equal(sameBytes(toBytes('ab'), toBytes('ac')), false);
    assert.equal(sameBytes(toBytes('ab'), toBytes('abc')), false);
  });

  it('slugifies to lowercase ASCII words', () => {
    assert.equal(slugify('Wallets and modes'), 'wallets-and-modes');
    assert.equal(slugify('  Café & Señor! '), 'cafe-senor');
    assert.equal(slugify('Target'), 'target');
  });

  it('trims blank lines at the ends only', () => {
    assert.deepEqual(trimBlankLines(['', ' ', 'a', '', 'b', '']), ['a', '', 'b']);
    assert.deepEqual(trimBlankLines(['', '  ']), []);
  });

  it('answers the named groups of a match, or null', () => {
    assert.deepEqual({ ...namedGroups<'n'>(/^(?<n>\d+)$/, '42') }, { n: '42' });
    assert.equal(namedGroups(/^(?<n>\d+)$/, 'x'), null);
  });
});
