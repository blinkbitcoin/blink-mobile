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

import {
  buildNotesToSelfBackupPayload,
  decryptNotesToSelfBackupPayload,
  deriveNotesToSelfBackupKeyHex,
  getNotesToSelfBackupFilename,
  NotesToSelfBackupErrorReason,
} from '@app/self-custodial/notes-to-self-backup/encryption';
import { deriveBundleEncryptionKeyHex } from '@app/self-custodial/recovery-bundle/identity';
import { encryptAesGcm } from '@app/utils/crypto';

const TEST_MNEMONIC =
  'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';
const OTHER_MNEMONIC = 'zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo wrong';
const WALLET = { network: 'regtest', walletIdentityPublicKey: '02ab' };
const NOTES = {
  'tx-1': { text: 'Rent March', updatedAt: 1_000 },
  'tx-2': { text: '', updatedAt: 2_000 },
};

const expectReason = (run: () => unknown, reason: string) => {
  expect(run).toThrow(expect.objectContaining({ reason }));
};

describe('notes to self backup file', () => {
  let key: string;
  beforeAll(async () => {
    key = await deriveNotesToSelfBackupKeyHex(TEST_MNEMONIC);
  });

  it('is named by network and wallet, never like a seed backup', () => {
    const name = getNotesToSelfBackupFilename('REGTEST', '02ab');

    expect(name).toBe('blink-spark-transaction-notes-regtest-02ab.json');
    expect(name.startsWith('blink-spark-backup-')).toBe(false);
  });

  it("takes a key from the seed that differs from the bundle's", async () => {
    expect(key).toMatch(/^[0-9a-f]{32}$/);
    expect(await deriveNotesToSelfBackupKeyHex(TEST_MNEMONIC)).toBe(key);
    expect(key).not.toBe(await deriveBundleEncryptionKeyHex(TEST_MNEMONIC));
  });

  it('reads back the notes it wrote, markers included', () => {
    const payload = buildNotesToSelfBackupPayload(NOTES, WALLET, key);

    expect(decryptNotesToSelfBackupPayload(payload, WALLET, key)).toEqual(NOTES);
  });

  it('keeps payment ids and notes out of the plain envelope', () => {
    const payload = buildNotesToSelfBackupPayload(NOTES, WALLET, key);

    expect(payload).not.toContain('tx-1');
    expect(payload).not.toContain('Rent');
    expect(JSON.parse(payload)).toEqual(
      expect.objectContaining({
        schema: 'blink.transaction-notes-backup.v1',
        cipher: 'AES-128-GCM',
        network: 'regtest',
        walletIdentityPublicKey: '02ab',
      }),
    );
  });

  it("refuses a file this seed can't decrypt", async () => {
    const otherKey = await deriveNotesToSelfBackupKeyHex(OTHER_MNEMONIC);
    const payload = buildNotesToSelfBackupPayload(NOTES, WALLET, otherKey);

    expectReason(
      () => decryptNotesToSelfBackupPayload(payload, WALLET, key),
      NotesToSelfBackupErrorReason.DecryptFailed,
    );
  });

  it('refuses a newer schema', () => {
    const payload = JSON.parse(buildNotesToSelfBackupPayload(NOTES, WALLET, key));

    expectReason(
      () =>
        decryptNotesToSelfBackupPayload(
          JSON.stringify({ ...payload, schema: 'blink.transaction-notes-backup.v2' }),
          WALLET,
          key,
        ),
      NotesToSelfBackupErrorReason.UnsupportedSchema,
    );
  });

  it("refuses a file that isn't one", () => {
    expectReason(
      () => decryptNotesToSelfBackupPayload('not json', WALLET, key),
      NotesToSelfBackupErrorReason.InvalidPayload,
    );
  });

  it("refuses another wallet's file, even with a rewritten envelope", () => {
    const other = { network: 'regtest', walletIdentityPublicKey: '03cd' };
    const payload = JSON.parse(buildNotesToSelfBackupPayload(NOTES, other, key));

    expectReason(
      () =>
        decryptNotesToSelfBackupPayload(
          JSON.stringify({ ...payload, walletIdentityPublicKey: '02ab' }),
          WALLET,
          key,
        ),
      NotesToSelfBackupErrorReason.WalletMismatch,
    );
  });

  it('refuses a file whose envelope names another wallet', () => {
    const payload = JSON.parse(buildNotesToSelfBackupPayload(NOTES, WALLET, key));

    expectReason(
      () =>
        decryptNotesToSelfBackupPayload(
          JSON.stringify({ ...payload, walletIdentityPublicKey: '03cd' }),
          WALLET,
          key,
        ),
      NotesToSelfBackupErrorReason.WalletMismatch,
    );
  });

  it('refuses a newer schema inside the encrypted data', () => {
    const payload = JSON.parse(buildNotesToSelfBackupPayload(NOTES, WALLET, key));
    const { data, iv } = encryptAesGcm(
      JSON.stringify({ schema: 'blink.transaction-notes.v2', ...WALLET, notes: NOTES }),
      key,
      { ivLength: 12 },
    );

    expectReason(
      () => decryptNotesToSelfBackupPayload(JSON.stringify({ ...payload, data, iv }), WALLET, key),
      NotesToSelfBackupErrorReason.UnsupportedSchema,
    );
  });
});
