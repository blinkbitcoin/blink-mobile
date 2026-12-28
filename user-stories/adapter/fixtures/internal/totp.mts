import { createHmac } from 'node:crypto';

/*
 * The six-digit code an authenticator app shows for a setup key (RFC 6238 with the defaults
 * every such app uses: SHA-1, thirty-second steps). The account fixture turns two-factor on
 * for a test account with it, as a person would with their phone.
 */

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const STEP_MS = 30_000;

/** A setup key's bytes: base32, as the backend hands it out. */
const keyBytes = (key: string): Buffer => {
  const letters = key.replace(/=+$/, '').toUpperCase();
  if (!/^[A-Z2-7]+$/.test(letters)) throw new Error(`setup key is not base32: "${key}"`);
  const bits = [...letters].map((letter) => ALPHABET.indexOf(letter).toString(2).padStart(5, '0'));
  const whole = bits.join('').match(/.{8}/g) as string[];
  return Buffer.from(whole.map((byte) => Number.parseInt(byte, 2)));
};

export const totpCode = (key: string, at: number): string => {
  const step = Buffer.alloc(8);
  step.writeBigUInt64BE(BigInt(Math.floor(at / STEP_MS)));
  const mac = createHmac('sha1', keyBytes(key)).update(step).digest();
  const offset = (mac.at(-1) as number) & 15;
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0');
};
