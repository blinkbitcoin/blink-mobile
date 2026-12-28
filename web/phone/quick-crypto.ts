// react-native-quick-crypto: Node's crypto, as far as the app and its libraries call it, on the
// browser's own random numbers and plain JavaScript hashes.
import { hmac } from '@noble/hashes/hmac.js';
import { pbkdf2 } from '@noble/hashes/pbkdf2.js';
import { sha256, sha512 } from '@noble/hashes/sha2.js';
import { Buffer } from 'buffer/index.js';
import { strict } from './phone.ts';

type Bytes = string | Uint8Array;
type Running = { update: (data: Uint8Array) => unknown; digest: () => Uint8Array };
type Hash = {
  update: (data: Bytes) => Hash;
  digest: (encoding?: BufferEncoding) => Buffer | string;
};

const HASHES = { sha256, sha512 };

/** The hash by Node's name for it: "SHA-256" and "sha256" are the same. */
const hashNamed = (name: string) => {
  const hash = HASHES[name.toLowerCase().replace('-', '') as keyof typeof HASHES];
  if (hash === undefined) throw new Error(`[web] no stand-in for the hash ${name}`);
  return hash;
};
const bytesOf = (data: Bytes): Uint8Array =>
  typeof data === 'string' ? Buffer.from(data) : new Uint8Array(data);

/** Node's way to use a hash: fed in parts, then asked for its digest. */
const hashing = (running: Running): Hash => {
  const hash: Hash = {
    update: (data) => {
      running.update(bytesOf(data));
      return hash;
    },
    digest: (encoding) => {
      const digest = Buffer.from(running.digest());
      return encoding === undefined ? digest : digest.toString(encoding);
    },
  };
  return hash;
};

export const constants = { RSA_PKCS1_OAEP_PADDING: 4 };
export const subtle = crypto.subtle;
export { Buffer };

export default strict('react-native-quick-crypto', {
  randomBytes: (length: number) => Buffer.from(crypto.getRandomValues(new Uint8Array(length))),
  randomUUID: () => crypto.randomUUID(),
  createHash: (name: string) => hashing(hashNamed(name).create()),
  createHmac: (name: string, key: Bytes) => hashing(hmac.create(hashNamed(name), bytesOf(key))),
  pbkdf2Sync: (password: Bytes, salt: Bytes, c: number, dkLen: number, name: string) =>
    Buffer.from(pbkdf2(hashNamed(name), password, salt, { c, dkLen })),
  getRandomValues: (into: Uint8Array<ArrayBuffer>) => crypto.getRandomValues(into),
  subtle,
  constants,
  Buffer,
});
