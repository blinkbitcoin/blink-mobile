import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { totpCode } from './totp.mts';

// RFC 6238, appendix B: the secret "12345678901234567890", SHA-1, the last six digits.
const SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'; // gitleaks:allow (RFC 6238's published example)

describe('totpCode', () => {
  it('gives the code an authenticator shows for a setup key at a time', () => {
    assert.equal(totpCode(SECRET, 59_000), '287082');
    assert.equal(totpCode(SECRET, 1_111_111_109_000), '081804');
    assert.equal(totpCode(SECRET, 1_111_111_111_000), '050471');
    assert.equal(totpCode(SECRET, 1_234_567_890_000), '005924');
    assert.equal(totpCode(SECRET, 2_000_000_000_000), '279037');
    assert.equal(totpCode(SECRET, 20_000_000_000_000), '353130');
  });

  it('reads a key as an authenticator does: either case, padding or none', () => {
    assert.equal(totpCode(SECRET.toLowerCase(), 59_000), '287082');
    assert.equal(totpCode('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ====', 59_000), '287082');
    // A key whose length is no whole number of bytes: the bits left over are dropped.
    assert.equal(totpCode('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQG', 59_000), '287082');
  });

  it('holds for the thirty seconds of its step and changes with the next', () => {
    assert.equal(totpCode(SECRET, 30_000), totpCode(SECRET, 59_999));
    assert.notEqual(totpCode(SECRET, 59_999), totpCode(SECRET, 60_000));
  });

  it('refuses a key that is not base32', () => {
    assert.throws(() => totpCode('not a key!', 0), /setup key is not base32: "not a key!"/);
  });
});
