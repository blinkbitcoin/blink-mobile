import assert from 'node:assert/strict';
import * as node from 'node:crypto';
import { it } from 'node:test';
import crypto from './quick-crypto.ts';

const bytes = new Uint8Array([1, 2, 3]);

it('hashes as Node does, fed in parts, by either name', () => {
  const ours = crypto.createHash('SHA-256').update('a').update(bytes).digest('hex');
  assert.equal(ours, node.createHash('sha256').update('a').update(bytes).digest('hex'));
  const raw = crypto.createHash('sha512').update('a').digest();
  assert.deepEqual([...raw], [...node.createHash('sha512').update('a').digest()]);
  assert.throws(() => crypto.createHash('md5'), /no stand-in for the hash md5/);
});

it('signs with a key and stretches a password as Node does', () => {
  const ours = crypto.createHmac('sha512', 'key').update('a').digest('hex');
  assert.equal(ours, node.createHmac('sha512', 'key').update('a').digest('hex'));
  const stretched = crypto.pbkdf2Sync('password', bytes, 2, 32, 'sha256');
  assert.equal(
    stretched.toString('hex'),
    node.pbkdf2Sync('password', bytes, 2, 32, 'sha256').toString('hex'),
  );
});

it('draws random bytes and identifiers from the browser', () => {
  assert.equal(crypto.randomBytes(16).length, 16);
  assert.notEqual(crypto.randomUUID(), crypto.randomUUID());
  assert.equal(crypto.getRandomValues(new Uint8Array(4)).length, 4);
});
