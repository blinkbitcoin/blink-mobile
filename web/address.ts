// What the played wallet is paid at: made up, and always the same for the same seed.
import { sha256 } from '@noble/hashes/sha2.js';
import { bech32m } from 'bech32';

const HEX = 16;

/** The same for the same words, as a real wallet's; not a key to anything. */
export const madeFrom = (text: string): string =>
  Array.from(sha256(new TextEncoder().encode(text)), (byte) =>
    byte.toString(HEX).padStart(2, '0'),
  ).join('');

const BECH32 = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';

/** An address or invoice that only looks like one: nothing here reads it back. */
export const addressOf = (seed: string, prefix: string, length: number): string =>
  prefix +
  Array.from({ length }, (_, at) => {
    const from = madeFrom(`${seed} ${Math.floor(at / 32)}`);
    return BECH32[Number.parseInt(from.slice((at % 32) * 2, (at % 32) * 2 + 2), HEX) % 32];
  }).join('');

const P = 2n ** 256n - 2n ** 32n - 977n;

const power = (base: bigint, exponent: bigint): bigint => {
  let result = 1n;
  let square = base % P;
  for (let left = exponent; left > 0n; left >>= 1n) {
    if (left & 1n) result = (result * square) % P;
    square = (square * square) % P;
  }
  return result;
};

/** Whether a point of secp256k1 has this x, which a taproot key must. */
export const isOnCurve = (x: bigint): boolean => power(x ** 3n + 7n, (P - 1n) / 2n) === 1n;

const BYTES = /../g;
const TAPROOT = 1;

/** A Bitcoin address of the test network, which the app checks when it is pasted into Send. */
export const depositAddress = (seed: string, turn = 0): string => {
  const key = madeFrom(`${seed} ${turn}`);
  if (!isOnCurve(BigInt(`0x${key}`))) return depositAddress(seed, turn + 1);
  const bytes = (key.match(BYTES) as string[]).map((byte) => Number.parseInt(byte, HEX));
  return bech32m.encode('bcrt', [TAPROOT, ...bech32m.toWords(bytes)]);
};
