import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  listLines,
  namedGroups,
  sameBytes,
  sameStrings,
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
  it('compares string lists in order', () => {
    assert.equal(sameStrings(['a', 'b'], ['a', 'b']), true);
    assert.equal(sameStrings(['a', 'b'], ['b', 'a']), false);
    assert.equal(sameStrings(['a'], ['a', 'b']), false);
  });

  it('lists lines indented, up to a maximum', () => {
    assert.equal(listLines(['a', 'b']), '  a\n  b');
    assert.equal(listLines(['a', 'b', 'c'], 2), '  a\n  b\n  … and 1 more');
  });
});
