import nodeCrypto from 'node:crypto';

const mockCreateDecipheriv = jest.fn();

jest.mock('react-native-quick-crypto', () => {
  const crypto = jest.requireActual('crypto') as typeof import('crypto');

  return {
    __esModule: true,
    default: {
      randomBytes: crypto.randomBytes,
      pbkdf2Sync: crypto.pbkdf2Sync,
      createCipheriv: crypto.createCipheriv,
      createDecipheriv: (...args: Parameters<typeof crypto.createDecipheriv>) =>
        mockCreateDecipheriv(...args),
      publicEncrypt: crypto.publicEncrypt,
      constants: crypto.constants,
    },
    Buffer,
  };
});

import {
  BackupPayloadError,
  BackupPayloadErrorReason,
  BackupProtection,
  buildBackupPayload,
  isEncryptedBackup,
  needsNewerVersion,
  normalizeBackupPassword,
  parseBackupMetadata,
  parseBackupPayload,
  parseEncryptedBackupPayload,
} from '@app/utils/backup-payload';

const reasonOf = (fn: () => unknown): string | undefined => {
  try {
    fn();
  } catch (err) {
    return err instanceof BackupPayloadError ? err.reason : undefined;
  }
  return undefined;
};

beforeEach(() => {
  const crypto = jest.requireActual('crypto') as typeof import('crypto');
  mockCreateDecipheriv.mockReset();
  mockCreateDecipheriv.mockImplementation(crypto.createDecipheriv);
});

describe('spark backup format', () => {
  const mnemonic =
    'youth indicate void nation bundle execute ritual artwork harvest genuine plunge captain';
  const walletIdentifier = '02abcdef0123456789abcdef0123456789abcdef0123456789abcdef01234567';
  const lightningAddress = 'alice@example.com';

  it('builds and parses an unencrypted payload', () => {
    const raw = buildBackupPayload(mnemonic, { walletIdentifier });

    expect(parseBackupPayload(raw)).toEqual({ mnemonic });
  });

  it('builds and parses an encrypted payload', () => {
    const raw = buildBackupPayload(mnemonic, {
      walletIdentifier,
      password: 'ValidPass1234!',
    });

    expect(parseEncryptedBackupPayload(raw, 'ValidPass1234!')).toEqual({ mnemonic });
  });

  it('persists cipher and kdf parameters for encrypted payloads', () => {
    const raw = buildBackupPayload(mnemonic, {
      walletIdentifier,
      password: 'ValidPass1234!',
    });
    const payload = JSON.parse(raw) as {
      encrypted: boolean;
      cipher: string;
      kdf: { name: string; iterations: number; digest: string; keyLen: number };
    };

    expect(payload.encrypted).toBe(true);
    expect(payload.cipher).toBe('AES-128-GCM');
    expect(payload.kdf).toEqual({
      name: 'PBKDF2',
      iterations: 600_000,
      digest: 'SHA-256',
      keyLen: 16,
    });
  });

  it('stores a 12-byte IV for encrypted payloads', () => {
    const raw = buildBackupPayload(mnemonic, {
      walletIdentifier,
      password: 'ValidPass1234!',
    });
    const payload = JSON.parse(raw) as { iv: string };

    expect(Buffer.from(payload.iv, 'base64')).toHaveLength(12);
  });

  it("throws BackupPayloadError with reason='wrong-password' on AES-GCM auth tag mismatch", () => {
    const raw = buildBackupPayload(mnemonic, {
      walletIdentifier,
      password: 'ValidPass1234!',
    });

    expect(() => parseEncryptedBackupPayload(raw, 'WrongPassword!1')).toThrow(BackupPayloadError);
    try {
      parseEncryptedBackupPayload(raw, 'WrongPassword!1');
    } catch (err) {
      expect(err).toBeInstanceOf(BackupPayloadError);
      expect((err as BackupPayloadError).reason).toBe(BackupPayloadErrorReason.WrongPassword);
    }
  });

  it("throws BackupPayloadError with reason='missing-crypto-fields' and names the salt field when salt is absent", () => {
    const raw = JSON.stringify({
      version: 1,
      walletIdentifier,
      createdAt: 1,
      encrypted: true,
      cipher: 'AES-128-GCM',
      kdf: {
        name: 'PBKDF2',
        iterations: 600_000,
        digest: 'SHA-256',
        keyLen: 16,
      },
      data: 'ZW5jcnlwdGVk',
      iv: 'aXY=',
    });

    try {
      parseEncryptedBackupPayload(raw, 'anyPassword');
      throw new Error('should have thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(BackupPayloadError);
      expect((err as BackupPayloadError).reason).toBe(BackupPayloadErrorReason.MissingCryptoFields);
      expect((err as BackupPayloadError).message).toContain('salt');
    }
  });

  it("throws BackupPayloadError with reason='missing-crypto-fields' and names the iv field when iv is empty", () => {
    const raw = JSON.stringify({
      version: 1,
      walletIdentifier,
      createdAt: 1,
      encrypted: true,
      cipher: 'AES-128-GCM',
      data: 'ZW5jcnlwdGVk',
      iv: '',
      salt: 'c2FsdA==',
    });

    try {
      parseEncryptedBackupPayload(raw, 'anyPassword');
      throw new Error('should have thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(BackupPayloadError);
      expect((err as BackupPayloadError).reason).toBe(BackupPayloadErrorReason.MissingCryptoFields);
      expect((err as BackupPayloadError).message).toContain('iv');
    }
  });

  it("throws BackupPayloadError with reason='missing-crypto-fields' and names the data field when data is absent", () => {
    const raw = JSON.stringify({
      version: 1,
      walletIdentifier,
      createdAt: 1,
      encrypted: true,
      cipher: 'AES-128-GCM',
      iv: 'aXY=',
      salt: 'c2FsdA==',
    });

    try {
      parseEncryptedBackupPayload(raw, 'anyPassword');
      throw new Error('should have thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(BackupPayloadError);
      expect((err as BackupPayloadError).reason).toBe(BackupPayloadErrorReason.MissingCryptoFields);
      expect((err as BackupPayloadError).message).toContain('data');
    }
  });

  it("throws BackupPayloadError with reason='needs-newer-version' on unknown cipher", () => {
    const raw = JSON.stringify({
      version: 1,
      walletIdentifier,
      createdAt: 1,
      encrypted: true,
      cipher: 'AES-256-CBC',
      data: 'ZW5jcnlwdGVk',
      iv: 'aXY=',
      salt: 'c2FsdA==',
    });

    try {
      parseEncryptedBackupPayload(raw, 'anyPassword');
      throw new Error('should have thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(BackupPayloadError);
      expect((err as BackupPayloadError).reason).toBe(BackupPayloadErrorReason.NeedsNewerVersion);
    }
  });

  it("throws BackupPayloadError with reason='invalid-mnemonic' when plain payload has empty mnemonic", () => {
    const raw = JSON.stringify({
      version: 1,
      walletIdentifier,
      createdAt: 1,
      encrypted: false,
      mnemonic: '',
    });

    try {
      parseBackupPayload(raw);
      throw new Error('should have thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(BackupPayloadError);
      expect((err as BackupPayloadError).reason).toBe(BackupPayloadErrorReason.InvalidMnemonic);
    }
  });

  it("throws BackupPayloadError with reason='invalid-mnemonic' when plain payload has no mnemonic field", () => {
    const raw = JSON.stringify({
      version: 1,
      walletIdentifier,
      createdAt: 1,
      encrypted: false,
    });

    try {
      parseBackupPayload(raw);
      throw new Error('should have thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(BackupPayloadError);
      expect((err as BackupPayloadError).reason).toBe(BackupPayloadErrorReason.InvalidMnemonic);
    }
  });

  it("throws BackupPayloadError with reason='invalid-mnemonic' when plain payload has non-string mnemonic", () => {
    const raw = JSON.stringify({
      version: 1,
      walletIdentifier,
      createdAt: 1,
      encrypted: false,
      mnemonic: 42,
    });

    try {
      parseBackupPayload(raw);
      throw new Error('should have thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(BackupPayloadError);
      expect((err as BackupPayloadError).reason).toBe(BackupPayloadErrorReason.InvalidMnemonic);
    }
  });

  it('produces different encrypted payload content across runs', () => {
    const first = JSON.parse(
      buildBackupPayload(mnemonic, { walletIdentifier, password: 'ValidPass1234!' }),
    ) as {
      data: string;
      iv: string;
    };
    const second = JSON.parse(
      buildBackupPayload(mnemonic, { walletIdentifier, password: 'ValidPass1234!' }),
    ) as {
      data: string;
      iv: string;
    };

    expect(first.data).not.toBe(second.data);
    expect(first.iv).not.toBe(second.iv);
  });

  it('isEncryptedBackup returns true for encrypted payloads', () => {
    const raw = buildBackupPayload(mnemonic, {
      walletIdentifier,
      password: 'ValidPass1234!',
    });
    expect(isEncryptedBackup(raw)).toBe(true);
  });

  it('isEncryptedBackup returns false for unencrypted payloads', () => {
    const raw = buildBackupPayload(mnemonic, { walletIdentifier });
    expect(isEncryptedBackup(raw)).toBe(false);
  });

  it('isEncryptedBackup returns false for invalid JSON', () => {
    expect(isEncryptedBackup('not json {{{')).toBe(false);
  });

  it("parseBackupPayload throws BackupPayloadError with reason='encrypted-requires-password' on encrypted payload", () => {
    const raw = buildBackupPayload(mnemonic, {
      walletIdentifier,
      password: 'ValidPass1234!',
    });

    try {
      parseBackupPayload(raw);
      throw new Error('should have thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(BackupPayloadError);
      expect((err as BackupPayloadError).reason).toBe(
        BackupPayloadErrorReason.EncryptedRequiresPassword,
      );
    }
  });

  it('parseEncryptedBackupPayload handles unencrypted payload', () => {
    const raw = buildBackupPayload(mnemonic, { walletIdentifier });
    expect(parseEncryptedBackupPayload(raw, 'anything')).toEqual({ mnemonic });
  });

  it('matches the app payload shape with standards-compliant AES-GCM output', () => {
    const raw = buildBackupPayload(mnemonic, {
      walletIdentifier,
      password: 'ValidPass1234!',
    });
    const payload = JSON.parse(raw) as { iv: string; data: string; salt: string };

    const key = nodeCrypto.pbkdf2Sync(
      'ValidPass1234!',
      Buffer.from(payload.salt, 'base64'),
      600_000,
      16,
      'sha256',
    );
    const iv = Buffer.from(payload.iv, 'base64');
    const encrypted = Buffer.from(payload.data, 'base64');
    const ciphertext = encrypted.subarray(0, encrypted.length - 16);
    const authTag = encrypted.subarray(encrypted.length - 16);
    const decipher = nodeCrypto.createDecipheriv('aes-128-gcm', key, iv);
    decipher.setAuthTag(authTag);

    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString(
      'utf8',
    );

    expect(decrypted).toBe(mnemonic);
  });

  describe('metadata', () => {
    it('includes walletIdentifier and version in encrypted payloads', () => {
      const raw = buildBackupPayload(mnemonic, {
        walletIdentifier,
        password: 'ValidPass1234!',
      });
      const payload = JSON.parse(raw) as {
        version: number;
        walletIdentifier: string;
        createdAt: number;
      };

      expect(payload.version).toBe(2);
      expect(payload.walletIdentifier).toBe(walletIdentifier);
      expect(typeof payload.createdAt).toBe('number');
    });

    it('includes walletIdentifier in unencrypted payloads', () => {
      const raw = buildBackupPayload(mnemonic, { walletIdentifier });
      const payload = JSON.parse(raw) as { walletIdentifier: string };

      expect(payload.walletIdentifier).toBe(walletIdentifier);
    });

    it('persists lightningAddress when provided', () => {
      const raw = buildBackupPayload(mnemonic, { walletIdentifier, lightningAddress });
      const payload = JSON.parse(raw) as { lightningAddress?: string };

      expect(payload.lightningAddress).toBe(lightningAddress);
    });

    it('omits lightningAddress when not provided', () => {
      const raw = buildBackupPayload(mnemonic, { walletIdentifier });
      const payload = JSON.parse(raw) as { lightningAddress?: string };

      expect(payload.lightningAddress).toBeUndefined();
    });

    it('parseBackupMetadata extracts metadata from unencrypted payload', () => {
      const raw = buildBackupPayload(mnemonic, { walletIdentifier, lightningAddress });

      expect(parseBackupMetadata(raw)).toEqual({
        version: 2,
        walletIdentifier,
        lightningAddress,
        createdAt: expect.any(Number),
        encrypted: false,
        protection: BackupProtection.None,
      });
    });

    it('parseBackupMetadata extracts metadata from encrypted payload without decrypting', () => {
      const raw = buildBackupPayload(mnemonic, {
        walletIdentifier,
        lightningAddress,
        password: 'ValidPass1234!',
      });

      expect(parseBackupMetadata(raw)).toEqual({
        version: 2,
        walletIdentifier,
        lightningAddress,
        createdAt: expect.any(Number),
        encrypted: true,
        protection: BackupProtection.Password,
      });
    });

    it('parseBackupMetadata returns null for invalid JSON', () => {
      expect(parseBackupMetadata('not json {{{')).toBeNull();
    });

    it('parseBackupMetadata returns null when walletIdentifier is missing', () => {
      const raw = JSON.stringify({ version: 1, mnemonic, encrypted: false });

      expect(parseBackupMetadata(raw)).toBeNull();
    });

    it('parseBackupMetadata returns null when walletIdentifier is an empty string', () => {
      expect(parseBackupMetadata(JSON.stringify({ walletIdentifier: '' }))).toBeNull();
    });

    it('parseBackupMetadata defaults a missing version and createdAt to 0 and encrypted to false', () => {
      const raw = JSON.stringify({
        walletIdentifier,
        version: '1',
        createdAt: 'yesterday',
        encrypted: 'true',
      });

      expect(parseBackupMetadata(raw)).toEqual({
        version: 0,
        walletIdentifier,
        lightningAddress: undefined,
        createdAt: 0,
        encrypted: false,
        protection: BackupProtection.None,
      });
    });

    it('stores a custom version when one is given', () => {
      const raw = buildBackupPayload(mnemonic, { walletIdentifier, version: 7 });

      expect(parseBackupMetadata(raw)?.version).toBe(7);
    });
  });

  it('reports an Error decrypt failure as wrong-password using its message', () => {
    const raw = buildBackupPayload(mnemonic, {
      walletIdentifier,
      password: 'ValidPass1234!',
    });
    mockCreateDecipheriv.mockImplementationOnce(() => {
      throw new Error('Unsupported state or unable to authenticate data');
    });

    expect(() => parseEncryptedBackupPayload(raw, 'ValidPass1234!')).toThrow(
      'AES-GCM decrypt failed: Unsupported state or unable to authenticate data',
    );
  });

  it('reports a non-Error decrypt failure as wrong-password using its string form', () => {
    const raw = buildBackupPayload(mnemonic, {
      walletIdentifier,
      password: 'ValidPass1234!',
    });
    const notAnError: unknown = 'native decrypt exploded';
    mockCreateDecipheriv.mockImplementationOnce(() => {
      throw notAnError;
    });

    let caught: unknown;
    try {
      parseEncryptedBackupPayload(raw, 'ValidPass1234!');
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(BackupPayloadError);
    expect((caught as BackupPayloadError).reason).toBe(BackupPayloadErrorReason.WrongPassword);
    expect((caught as BackupPayloadError).message).toBe(
      'AES-GCM decrypt failed: native decrypt exploded',
    );
  });

  describe('version 2', () => {
    it("writes version 2 with protection 'none' for a backup without a password", () => {
      const payload = JSON.parse(buildBackupPayload(mnemonic, { walletIdentifier })) as {
        version: number;
        protection: string;
        encrypted: boolean;
      };

      expect(payload.version).toBe(2);
      expect(payload.protection).toBe('none');
      expect(payload.encrypted).toBe(false);
    });

    it("writes protection 'password' and keeps encrypted: true, so an older app still restores it", () => {
      const payload = JSON.parse(
        buildBackupPayload(mnemonic, { walletIdentifier, password: 'ValidPass1234!' }),
      ) as { protection: string; encrypted: boolean };

      expect(payload.protection).toBe('password');
      expect(payload.encrypted).toBe(true);
    });

    it('writes no protection field into a version-1 file', () => {
      const payload = JSON.parse(
        buildBackupPayload(mnemonic, { walletIdentifier, version: 1 }),
      ) as { protection?: string };

      expect(payload.protection).toBeUndefined();
    });

    it('opens with the password however it is spaced', () => {
      const raw = buildBackupPayload(mnemonic, {
        walletIdentifier,
        password: 'velvet lantern pebble harbor violin',
      });

      expect(parseEncryptedBackupPayload(raw, ' velvet  lantern pebble   harbor violin ')).toEqual({
        mnemonic,
      });
    });

    it('opens with the password however its accents are composed', () => {
      const composed = 'caf\u00e9 mi billetera segura';
      const decomposed = 'cafe\u0301 mi billetera segura';
      const raw = buildBackupPayload(mnemonic, { walletIdentifier, password: decomposed });

      expect(parseEncryptedBackupPayload(raw, composed)).toEqual({ mnemonic });
    });

    it('derives the key from the normalized password, which an older app types as is', () => {
      const raw = buildBackupPayload(mnemonic, {
        walletIdentifier,
        password: 'velvet  lantern pebble harbor violin ',
      });
      const payload = JSON.parse(raw) as { iv: string; data: string; salt: string };

      const key = nodeCrypto.pbkdf2Sync(
        'velvet lantern pebble harbor violin',
        Buffer.from(payload.salt, 'base64'),
        600_000,
        16,
        'sha256',
      );
      const encrypted = Buffer.from(payload.data, 'base64');
      const decipher = nodeCrypto.createDecipheriv(
        'aes-128-gcm',
        key,
        Buffer.from(payload.iv, 'base64'),
      );
      decipher.setAuthTag(encrypted.subarray(encrypted.length - 16));
      const decrypted = Buffer.concat([
        decipher.update(encrypted.subarray(0, encrypted.length - 16)),
        decipher.final(),
      ]).toString('utf8');

      expect(decrypted).toBe(mnemonic);
    });

    it('still refuses a different password', () => {
      const raw = buildBackupPayload(mnemonic, {
        walletIdentifier,
        password: 'velvet lantern pebble harbor violin',
      });

      expect(reasonOf(() => parseEncryptedBackupPayload(raw, 'velvet lantern'))).toBe(
        BackupPayloadErrorReason.WrongPassword,
      );
    });
  });

  describe('version 1', () => {
    it('uses the password exactly as typed', () => {
      const raw = buildBackupPayload(mnemonic, {
        walletIdentifier,
        password: 'mi billetera  segura 2024',
        version: 1,
      });

      expect(reasonOf(() => parseEncryptedBackupPayload(raw, 'mi billetera segura 2024'))).toBe(
        BackupPayloadErrorReason.WrongPassword,
      );
      expect(parseEncryptedBackupPayload(raw, 'mi billetera  segura 2024')).toEqual({
        mnemonic,
      });
    });

    it('reads the protection from encrypted', () => {
      const plain = buildBackupPayload(mnemonic, { walletIdentifier, version: 1 });
      const protectedRaw = buildBackupPayload(mnemonic, {
        walletIdentifier,
        password: 'ValidPass1234!',
        version: 1,
      });

      expect(parseBackupMetadata(plain)?.protection).toBe(BackupProtection.None);
      expect(parseBackupMetadata(protectedRaw)?.protection).toBe(BackupProtection.Password);
      expect(isEncryptedBackup(protectedRaw)).toBe(true);
    });
  });

  describe('normalizeBackupPassword', () => {
    it('trims, collapses runs of spaces and composes to NFC', () => {
      expect(normalizeBackupPassword('  a  b   c ')).toBe('a b c');
      expect(normalizeBackupPassword('cafe\u0301')).toBe('caf\u00e9');
    });

    it('keeps single spaces and case', () => {
      expect(normalizeBackupPassword('Velvet Lantern')).toBe('Velvet Lantern');
    });
  });

  describe('a file from a newer app', () => {
    const crypto = {
      encrypted: true,
      cipher: 'AES-128-GCM',
      kdf: { name: 'PBKDF2', iterations: 600_000, digest: 'SHA-256', keyLen: 16 },
      data: 'ZW5jcnlwdGVk',
      iv: 'aXY=',
      salt: 'c2FsdA==',
    };
    const file = (fields: Record<string, unknown>) =>
      JSON.stringify({ walletIdentifier, createdAt: 1, ...fields });

    const newer: readonly [string, string][] = [
      ['an unknown version', file({ version: 3, encrypted: false, mnemonic })],
      ['a passkey file (not supported yet)', file({ version: 2, protection: 'passkey' })],
      ['a version-2 file without a protection', file({ version: 2, mnemonic })],
      [
        'an unknown key method',
        file({
          version: 2,
          protection: 'password',
          ...crypto,
          kdf: { ...crypto.kdf, name: 'argon2id' },
        }),
      ],
      [
        'more key rounds',
        file({
          version: 2,
          protection: 'password',
          ...crypto,
          kdf: { ...crypto.kdf, iterations: 1_000_000 },
        }),
      ],
      [
        'a version-2 password file without a key method',
        file({ version: 2, protection: 'password', ...crypto, kdf: undefined }),
      ],
      ['an unknown cipher', file({ version: 1, ...crypto, cipher: 'AES-256-GCM' })],
    ];

    it.each(newer)('is recognized for %s', (_label, raw) => {
      expect(needsNewerVersion(raw)).toBe(true);
    });

    it.each(newer)('is never decrypted for %s', (_label, raw) => {
      expect(reasonOf(() => parseEncryptedBackupPayload(raw, 'anyPassword'))).toBe(
        BackupPayloadErrorReason.NeedsNewerVersion,
      );
    });

    it('is refused by parseBackupPayload', () => {
      expect(
        reasonOf(() => parseBackupPayload(file({ version: 3, encrypted: false, mnemonic }))),
      ).toBe(BackupPayloadErrorReason.NeedsNewerVersion);
    });

    it('has no known protection in its metadata', () => {
      expect(parseBackupMetadata(file({ version: 3 }))?.protection).toBeNull();
    });

    it("isn't reported for files this app reads", () => {
      expect(needsNewerVersion(buildBackupPayload(mnemonic, { walletIdentifier }))).toBe(false);
      expect(
        needsNewerVersion(
          buildBackupPayload(mnemonic, { walletIdentifier, password: 'ValidPass1234!' }),
        ),
      ).toBe(false);
      expect(needsNewerVersion(file({ version: 1, ...crypto, kdf: undefined }))).toBe(false);
      expect(needsNewerVersion('not json {{{')).toBe(false);
    });
  });
});
