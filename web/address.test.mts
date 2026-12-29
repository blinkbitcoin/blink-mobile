import assert from 'node:assert/strict';
import { it } from 'node:test';
import { bech32m } from 'bech32';
import { depositAddress, isOnCurve } from './address.ts';

it('is a taproot address of the test network, the same one for the same seed', () => {
  const address = depositAddress('wallet 1');
  const { prefix, words } = bech32m.decode(address);
  assert.equal(prefix, 'bcrt');
  assert.equal(words[0], 1);
  assert.equal(bech32m.fromWords(words.slice(1)).length, 32);
  assert.equal(depositAddress('wallet 1'), address);
  assert.notEqual(depositAddress('wallet 2'), address);
});

it('is one a wallet can check: its key is a point of the curve, as only half of all numbers are', () => {
  const generator = 0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798n;
  assert.equal(isOnCurve(generator), true);
  assert.equal(isOnCurve(5n), false);
  for (const seed of ['a', 'b', 'c', 'd', 'e']) {
    const [, ...key] = bech32m.decode(depositAddress(seed)).words;
    const hex = Buffer.from(bech32m.fromWords(key)).toString('hex');
    assert.equal(isOnCurve(BigInt(`0x${hex}`)), true);
  }
});
