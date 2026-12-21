jest.mock('react-native-quick-crypto', () => {
  const crypto = jest.requireActual('crypto') as typeof import('crypto');

  return {
    __esModule: true,
    default: {
      randomBytes: crypto.randomBytes,
      createCipheriv: crypto.createCipheriv,
      createDecipheriv: crypto.createDecipheriv,
      createHmac: crypto.createHmac,
      createHash: crypto.createHash,
    },
    Buffer,
  };
});

/** Set by a test to make the AES-GCM decrypt throw; the real one runs otherwise. */
let mockDecryptFailure: unknown = null;
jest.mock('@app/utils/crypto', () => {
  const actual = jest.requireActual('@app/utils/crypto');
  return {
    ...actual,
    decryptAesGcm: (...args: Parameters<typeof actual.decryptAesGcm>) => {
      if (mockDecryptFailure !== null) throw mockDecryptFailure;
      return actual.decryptAesGcm(...args);
    },
  };
});

import {
  buildEncryptedBundlePayload,
  decryptBundleBackupPayload,
  parseBundleBackupMetadata,
  RecoveryBundlePayloadError,
  RecoveryBundlePayloadErrorReason,
} from '@app/self-custodial/recovery-bundle/encryption';
import {
  RECOVERY_BUNDLE_SCHEMA,
  type RecoveryBundle,
} from '@app/self-custodial/recovery-bundle/types';

const TEST_MNEMONIC =
  'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';

const bundle: RecoveryBundle = {
  schema: RECOVERY_BUNDLE_SCHEMA,
  createdAt: '2026-07-12T00:00:00.000Z',
  network: 'MAINNET',
  operatorSet: 'breez-sdk',
  walletIdentityPublicKey: '02'.padEnd(66, 'ab'),
  sparkSdkVersion: 'breez-sdk-spark-react-native',
  appVersion: '1.0.1',
  leaves: [{ id: 'leaf-1', status: 'AVAILABLE', valueSats: 32768, treeNodeHex: 'deadbeef' }],
  nodes: [
    { id: 'leaf-1', treeNodeHex: 'deadbeef' },
    { id: 'root-1', treeNodeHex: 'cafebabe' },
  ],
  balances: {
    btcSats: '32768',
    usdb: { amount: '0.00', status: 'not-covered-by-bitcoin-unilateral-exit' },
  },
};

describe('recovery bundle encrypted payload', () => {
  afterEach(() => {
    mockDecryptFailure = null;
  });

  it('roundtrips encrypt/decrypt with the seed-derived key', async () => {
    const payload = await buildEncryptedBundlePayload(bundle, TEST_MNEMONIC);
    await expect(decryptBundleBackupPayload(payload, TEST_MNEMONIC)).resolves.toEqual(bundle);
  });

  it('keeps only non-sensitive metadata in plaintext', async () => {
    const payload = await buildEncryptedBundlePayload(bundle, TEST_MNEMONIC);
    expect(payload).not.toContain('deadbeef');
    expect(payload).not.toContain('32768');

    const metadata = parseBundleBackupMetadata(payload);
    expect(metadata).toEqual({
      network: 'MAINNET',
      walletIdentityPublicKey: bundle.walletIdentityPublicKey,
      bundleCreatedAt: bundle.createdAt,
    });
  });

  it('fails to decrypt with a different seed', async () => {
    const payload = await buildEncryptedBundlePayload(bundle, TEST_MNEMONIC);
    const otherMnemonic =
      'youth indicate void nation bundle execute ritual artwork harvest genuine plunge captain';
    await expect(decryptBundleBackupPayload(payload, otherMnemonic)).rejects.toThrow(
      RecoveryBundlePayloadError,
    );
  });

  it('rejects a payload whose ciphertext was tampered with (GCM auth)', async () => {
    const payload = await buildEncryptedBundlePayload(bundle, TEST_MNEMONIC);
    const parsed = JSON.parse(payload);
    // Flip one byte of the ciphertext; GCM authentication must reject it
    // even though the correct seed-derived key is used.
    const data = Buffer.from(parsed.data, 'base64');
    // eslint-disable-next-line no-bitwise -- flipping one ciphertext bit
    data[0] ^= 0x01;
    parsed.data = data.toString('base64');

    await expect(
      decryptBundleBackupPayload(JSON.stringify(parsed), TEST_MNEMONIC),
    ).rejects.toMatchObject({
      name: 'RecoveryBundlePayloadError',
      reason: 'decrypt-failed',
    });
  });

  it('rejects payloads with an unknown schema', async () => {
    await expect(
      decryptBundleBackupPayload(JSON.stringify({ schema: 'other' }), TEST_MNEMONIC),
    ).rejects.toThrow(/Unsupported/);
  });

  it('rejects a payload whose plaintext envelope disagrees with the encrypted bundle', async () => {
    const payload = await buildEncryptedBundlePayload(bundle, TEST_MNEMONIC);
    const tampered = JSON.parse(payload);
    // The encrypted bundle still says MAINNET; only the plaintext envelope lies.
    tampered.network = 'REGTEST';

    await expect(
      decryptBundleBackupPayload(JSON.stringify(tampered), TEST_MNEMONIC),
    ).rejects.toMatchObject({
      name: 'RecoveryBundlePayloadError',
      reason: 'envelope-mismatch',
    });
  });

  it('returns null metadata for non-bundle JSON', () => {
    expect(parseBundleBackupMetadata('{}')).toBeNull();
    expect(parseBundleBackupMetadata('not json')).toBeNull();
  });

  it('returns null metadata when a bundle payload lacks one of its plaintext fields', async () => {
    const payload = JSON.parse(await buildEncryptedBundlePayload(bundle, TEST_MNEMONIC));
    for (const field of ['walletIdentityPublicKey', 'bundleCreatedAt', 'network']) {
      const { [field]: _dropped, ...rest } = payload;
      expect(parseBundleBackupMetadata(JSON.stringify(rest))).toBeNull();
    }
  });

  it('rejects a payload that is not JSON as invalid', async () => {
    await expect(decryptBundleBackupPayload('not json', TEST_MNEMONIC)).rejects.toMatchObject({
      reason: 'invalid-payload',
      message: expect.stringContaining('not valid JSON'),
    });
  });

  it('names a non-Error parse failure in the invalid-payload message', async () => {
    jest.spyOn(JSON, 'parse').mockImplementationOnce(() => {
      throw 'parser gone';
    });

    await expect(decryptBundleBackupPayload('{}', TEST_MNEMONIC)).rejects.toMatchObject({
      reason: 'invalid-payload',
      message: expect.stringContaining('parser gone'),
    });
  });

  it('rejects a payload with the right schema but another cipher', async () => {
    const payload = JSON.parse(await buildEncryptedBundlePayload(bundle, TEST_MNEMONIC));

    await expect(
      decryptBundleBackupPayload(JSON.stringify({ ...payload, cipher: 'other' }), TEST_MNEMONIC),
    ).rejects.toMatchObject({ reason: 'unsupported-schema' });
  });

  it.each(['iv', 'data'])('rejects a payload without its %s', async (field) => {
    const { [field]: _dropped, ...rest } = JSON.parse(
      await buildEncryptedBundlePayload(bundle, TEST_MNEMONIC),
    );

    await expect(
      decryptBundleBackupPayload(JSON.stringify(rest), TEST_MNEMONIC),
    ).rejects.toMatchObject({
      reason: 'invalid-payload',
      message: expect.stringContaining('iv/data'),
    });
  });

  it('names a non-Error decrypt failure in the decrypt-failed message', async () => {
    const payload = await buildEncryptedBundlePayload(bundle, TEST_MNEMONIC);
    mockDecryptFailure = 'cipher gone';

    await expect(decryptBundleBackupPayload(payload, TEST_MNEMONIC)).rejects.toMatchObject({
      reason: 'decrypt-failed',
      message: expect.stringContaining('cipher gone'),
    });
  });

  it('names an Error decrypt failure by its message', async () => {
    const payload = await buildEncryptedBundlePayload(bundle, TEST_MNEMONIC);
    mockDecryptFailure = new Error('bad tag');

    await expect(decryptBundleBackupPayload(payload, TEST_MNEMONIC)).rejects.toMatchObject({
      reason: RecoveryBundlePayloadErrorReason.DecryptFailed,
      message: 'Recovery bundle decrypt failed: bad tag',
    });
  });

  it('rejects a decrypted bundle of another schema', async () => {
    const payload = await buildEncryptedBundlePayload(
      { ...bundle, schema: 'other' } as unknown as RecoveryBundle,
      TEST_MNEMONIC,
    );

    await expect(decryptBundleBackupPayload(payload, TEST_MNEMONIC)).rejects.toMatchObject({
      reason: 'unsupported-schema',
      message: expect.stringContaining('unexpected bundle schema'),
    });
  });

  it.each([
    ['walletIdentityPublicKey', '03'.padEnd(66, 'cd')],
    ['bundleCreatedAt', '2026-07-13T00:00:00.000Z'],
  ])(
    'rejects a payload whose plaintext %s disagrees with the encrypted bundle',
    async (field, value) => {
      const payload = JSON.parse(await buildEncryptedBundlePayload(bundle, TEST_MNEMONIC));

      await expect(
        decryptBundleBackupPayload(JSON.stringify({ ...payload, [field]: value }), TEST_MNEMONIC),
      ).rejects.toMatchObject({ reason: 'envelope-mismatch' });
    },
  );
});
