import nodeCrypto from 'node:crypto';

jest.mock('react-native-quick-crypto', () => {
  const crypto = jest.requireActual('crypto') as typeof import('crypto');

  return {
    __esModule: true,
    default: {
      randomBytes: crypto.randomBytes,
      pbkdf2Sync: crypto.pbkdf2Sync,
      createCipheriv: crypto.createCipheriv,
      createDecipheriv: crypto.createDecipheriv,
      createHmac: crypto.createHmac,
      createHash: crypto.createHash,
      constants: crypto.constants,
    },
    Buffer,
  };
});

jest.mock('@bitcoinerlab/secp256k1', () => {
  const actual = jest.requireActual(
    '@bitcoinerlab/secp256k1',
  ) as typeof import('@bitcoinerlab/secp256k1');

  return {
    ...actual,
    privateAdd: jest.fn(actual.privateAdd),
    pointFromScalar: jest.fn(actual.pointFromScalar),
  };
});

import {
  defaultAccountNumber,
  deriveBundleEncryptionKeyHex,
  deriveIdentityKeyPair,
  sha256,
  signChallenge,
} from '@app/self-custodial/recovery-bundle/identity';
import * as secp256k1 from '@bitcoinerlab/secp256k1';
import { Network } from '@breeztech/breez-sdk-spark-react-native';

/**
 * Golden vectors computed with an independent pure-Python BIP32/BIP39
 * implementation (hashlib/hmac + textbook secp256k1 math) for the path
 * m/8797555'/{account}'/0'. The path itself is confirmed against both the
 * official JS spark-sdk (`hdkey.derive("m/8797555'/{account}'/0'")`) and the
 * vendored Rust SDK's default_signer.rs.
 */
const TEST_MNEMONIC =
  'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';
const MAINNET_IDENTITY_PUB = '0281363910b0dc0015a4a25e758da30f0e28388ea5252c0e3713936f2d4ef7d3d5';
const MAINNET_IDENTITY_PRIV = '07ede284a8976f380b6922de4b14f3a30d1c09b4e57e12cebad5d37ee2e2e6c1';
const REGTEST_IDENTITY_PUB = '02698b27ac308b275671b3ca25436346469d04a5bba578ae39feba1d65897a6abc';

describe('spark identity derivation', () => {
  it('uses the network-dependent default account number (mainnet=1, regtest=0)', () => {
    expect(defaultAccountNumber(Network.Mainnet)).toBe(1);
    expect(defaultAccountNumber(Network.Regtest)).toBe(0);
  });

  it("derives the mainnet identity key at m/8797555'/1'/0'", async () => {
    const keyPair = await deriveIdentityKeyPair(TEST_MNEMONIC, Network.Mainnet);
    expect(Buffer.from(keyPair.privateKey).toString('hex')).toBe(MAINNET_IDENTITY_PRIV);
    expect(Buffer.from(keyPair.publicKey).toString('hex')).toBe(MAINNET_IDENTITY_PUB);
  });

  it("derives the regtest identity key at m/8797555'/0'/0'", async () => {
    const keyPair = await deriveIdentityKeyPair(TEST_MNEMONIC, Network.Regtest);
    expect(Buffer.from(keyPair.publicKey).toString('hex')).toBe(REGTEST_IDENTITY_PUB);
  });

  it('respects an explicit account number override', async () => {
    const withOverride = await deriveIdentityKeyPair(TEST_MNEMONIC, Network.Regtest, 1);
    expect(Buffer.from(withOverride.publicKey).toString('hex')).toBe(MAINNET_IDENTITY_PUB);
  });

  it('refuses a child key the curve rejects instead of returning it', async () => {
    jest.mocked(secp256k1.privateAdd).mockReturnValueOnce(null);
    await expect(deriveIdentityKeyPair(TEST_MNEMONIC, Network.Mainnet)).rejects.toThrow(
      /invalid child key/,
    );
  });

  it('refuses an identity key without a public point', async () => {
    jest.mocked(secp256k1.pointFromScalar).mockReturnValueOnce(null);
    await expect(deriveIdentityKeyPair(TEST_MNEMONIC, Network.Mainnet)).rejects.toThrow(
      /invalid identity key/,
    );
  });
});

describe('challenge signing', () => {
  it('produces a DER-encoded ECDSA signature over sha256(message) that verifies', async () => {
    const keyPair = await deriveIdentityKeyPair(TEST_MNEMONIC, Network.Mainnet);
    const message = Uint8Array.from(Buffer.from('challenge-bytes', 'utf8'));

    const der = signChallenge(message, keyPair.privateKey);

    // DER structure: 0x30 len 0x02 lenR R 0x02 lenS S
    expect(der[0]).toBe(0x30);
    expect(der[1]).toBe(der.length - 2);
    expect(der[2]).toBe(0x02);
    const rLength = der[3];
    const r = der.subarray(4, 4 + rLength);
    expect(der[4 + rLength]).toBe(0x02);
    const s = der.subarray(4 + rLength + 2);

    const pad32 = (bytes: Uint8Array): Buffer => {
      const stripped = Buffer.from(bytes).subarray(Math.max(0, bytes.length - 32), bytes.length);
      return Buffer.concat([Buffer.alloc(32 - stripped.length, 0), stripped]);
    };
    const compact = Uint8Array.from(Buffer.concat([pad32(r), pad32(s)]));

    expect(secp256k1.verify(sha256(message), keyPair.publicKey, compact)).toBe(true);
    // node's crypto agrees the DER signature is valid for this key
    const spki = nodeCrypto.createPublicKey({
      key: Buffer.concat([
        Buffer.from('3036301006072a8648ce3d020106052b8104000a032200', 'hex'),
        Buffer.from(keyPair.publicKey),
      ]),
      format: 'der',
      type: 'spki',
    });
    expect(
      nodeCrypto.verify(
        'sha256',
        Buffer.from(message),
        { key: spki, dsaEncoding: 'der' },
        Buffer.from(der),
      ),
    ).toBe(true);
  });
});

describe('challenge signature canonicalization', () => {
  const SECP256K1_N = BigInt('0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141');

  const extractS = (der: Uint8Array): bigint => {
    const rLength = der[3];
    const s = der.subarray(4 + rLength + 2);
    return BigInt(`0x${Buffer.from(s).toString('hex')}`);
  };

  it('is deterministic and low-S', async () => {
    // Low-S is inherited from the secp256k1 dependency's default; nothing in
    // our code enforces it. The operators (like Bitcoin consensus tooling)
    // may reject high-S signatures, so pin the property against a dependency
    // bump silently changing it. Determinism (RFC 6979) makes the pin stable.
    const keyPair = await deriveIdentityKeyPair(TEST_MNEMONIC, Network.Mainnet);
    const message = Uint8Array.from(Buffer.from('challenge-bytes', 'utf8'));

    const first = signChallenge(message, keyPair.privateKey);
    const second = signChallenge(message, keyPair.privateKey);

    expect(Buffer.from(first).toString('hex')).toBe(Buffer.from(second).toString('hex'));
    const s = extractS(first);
    expect(s > 0n).toBe(true);
    expect(s <= SECP256K1_N / 2n).toBe(true);
  });

  it('drops a leading zero byte so the DER integer stays minimal', async () => {
    const CHALLENGE_WITH_LEADING_ZERO_R = 'challenge-55';
    const keyPair = await deriveIdentityKeyPair(TEST_MNEMONIC, Network.Mainnet);
    const message = Uint8Array.from(Buffer.from(CHALLENGE_WITH_LEADING_ZERO_R, 'utf8'));
    const compactR = secp256k1.sign(sha256(message), keyPair.privateKey).subarray(0, 32);
    expect(compactR[0]).toBe(0);

    const der = signChallenge(message, keyPair.privateKey);

    expect(der[3]).toBe(31);
    expect(Buffer.from(der.subarray(4, 35))).toEqual(Buffer.from(compactR.subarray(1)));
  });
});

describe('bundle encryption key derivation', () => {
  it('is deterministic and produces a 16-byte hex key', async () => {
    const key1 = await deriveBundleEncryptionKeyHex(TEST_MNEMONIC);
    const key2 = await deriveBundleEncryptionKeyHex(TEST_MNEMONIC);
    expect(key1).toBe(key2);
    expect(key1).toMatch(/^[0-9a-f]{32}$/);
  });

  it('matches the documented derivation: HMAC-SHA256(seed, context) first 16 bytes', async () => {
    const seed = nodeCrypto.pbkdf2Sync(
      TEST_MNEMONIC.normalize('NFKD'),
      'mnemonic',
      2048,
      64,
      'sha512',
    );
    const expected = nodeCrypto
      .createHmac('sha256', seed)
      .update('blink:recovery-bundle:aes-128-gcm:v1')
      .digest()
      .subarray(0, 16)
      .toString('hex');
    expect(await deriveBundleEncryptionKeyHex(TEST_MNEMONIC)).toBe(expected);
  });
});
