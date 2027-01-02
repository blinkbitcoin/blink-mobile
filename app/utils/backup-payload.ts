import {
  decryptAesGcm,
  deriveKeyFromPassword,
  encryptAesGcm,
  PBKDF2_DIGEST,
  PBKDF2_ITERATIONS,
  PBKDF2_KEY_LENGTH,
} from './crypto';

/** How a backup is protected, written from version 2 on. Version-1 files say it with
 *  `encrypted` alone. "passkey" is reserved for blink-wip#2051: until that ships it is
 *  unknown here, so such a file asks for a newer app. */
export const BackupProtection = {
  None: 'none',
  Password: 'password',
} as const;

export type BackupProtection = (typeof BackupProtection)[keyof typeof BackupProtection];

type BaseBackupPayload = {
  version: number;
  walletIdentifier: string;
  lightningAddress?: string;
  createdAt: number;
  /** Absent in version-1 files. */
  protection?: BackupProtection;
};

type PlainBackupPayload = BaseBackupPayload & {
  encrypted: false;
  mnemonic: string;
};

type EncryptedBackupPayload = BaseBackupPayload & {
  encrypted: true;
  kdf: typeof KDF_PARAMS;
  cipher: typeof CIPHER;
  data: string;
  iv: string;
  salt: string;
};

export type BackupPayload = PlainBackupPayload | EncryptedBackupPayload;

export type BackupMetadata = {
  version: number;
  walletIdentifier: string;
  lightningAddress?: string;
  createdAt: number;
  encrypted: boolean;
  /** Null when the file was written by a newer app and its protection is unknown. */
  protection: BackupProtection | null;
};

type BuildOptions = {
  walletIdentifier: string;
  lightningAddress?: string;
  password?: string;
  version?: number;
};

/** Version 2 says how the file is protected and normalizes its password. Password
 *  files keep `encrypted: true` and version 1's key method, so an older app still
 *  restores them. */
export const CURRENT_BACKUP_VERSION = 2;
const GCM_IV_LENGTH = 12;
const CIPHER = 'AES-128-GCM' as const;

const KDF_PARAMS = {
  name: 'PBKDF2',
  iterations: PBKDF2_ITERATIONS,
  digest: PBKDF2_DIGEST,
  keyLen: PBKDF2_KEY_LENGTH,
} as const;

/** A version-2 password is the same password however it is spaced or composed: NFC,
 *  trimmed, and runs of spaces collapsed to one. Version-1 files never pass through
 *  this, since their key came from the password exactly as typed. */
export const normalizeBackupPassword = (password: string): string =>
  password.normalize('NFC').trim().replace(/ {2,}/g, ' ');

const passwordForVersion = (password: string, version: number): string =>
  version >= CURRENT_BACKUP_VERSION ? normalizeBackupPassword(password) : password;

const buildBase = ({
  walletIdentifier,
  lightningAddress,
  version,
  protection,
}: {
  walletIdentifier: string;
  lightningAddress?: string;
  version: number;
  protection: BackupProtection;
}): BaseBackupPayload => {
  const base: BaseBackupPayload = {
    version,
    walletIdentifier,
    createdAt: Date.now(),
  };
  if (lightningAddress) base.lightningAddress = lightningAddress;
  if (version >= CURRENT_BACKUP_VERSION) base.protection = protection;
  return base;
};

export const buildBackupPayload = (mnemonic: string, opts: BuildOptions): string => {
  const { walletIdentifier, lightningAddress, password, version = CURRENT_BACKUP_VERSION } = opts;
  const protection = password ? BackupProtection.Password : BackupProtection.None;
  const base = buildBase({ walletIdentifier, lightningAddress, version, protection });

  if (!password) {
    const payload: PlainBackupPayload = { ...base, encrypted: false, mnemonic };
    return JSON.stringify(payload);
  }

  const { key, salt } = deriveKeyFromPassword(passwordForVersion(password, version));
  const { data, iv } = encryptAesGcm(mnemonic, key, { ivLength: GCM_IV_LENGTH });

  const payload: EncryptedBackupPayload = {
    ...base,
    encrypted: true,
    kdf: KDF_PARAMS,
    cipher: CIPHER,
    data,
    iv,
    salt,
  };
  return JSON.stringify(payload);
};

export const BackupPayloadErrorReason = {
  WrongPassword: 'wrong-password',
  MissingCryptoFields: 'missing-crypto-fields',
  InvalidMnemonic: 'invalid-mnemonic',
  EncryptedRequiresPassword: 'encrypted-requires-password',
  /** Written by a newer app: an unknown version, protection, key method or cipher. */
  NeedsNewerVersion: 'needs-newer-version',
} as const;

export type BackupPayloadErrorReason =
  (typeof BackupPayloadErrorReason)[keyof typeof BackupPayloadErrorReason];

export class BackupPayloadError extends Error {
  constructor(
    readonly reason: BackupPayloadErrorReason,
    message: string,
  ) {
    super(message);
    this.name = 'BackupPayloadError';
  }
}

const ensureValidMnemonic = (mnemonic: unknown): string => {
  if (typeof mnemonic !== 'string' || !mnemonic) {
    throw new BackupPayloadError(
      BackupPayloadErrorReason.InvalidMnemonic,
      'Backup payload yielded empty or non-string mnemonic',
    );
  }
  return mnemonic;
};

const REQUIRED_CRYPTO_FIELDS = ['salt', 'iv', 'data'] as const;

type RequiredCryptoField = (typeof REQUIRED_CRYPTO_FIELDS)[number];

const findMissingCryptoField = (parsed: EncryptedBackupPayload): RequiredCryptoField | undefined =>
  REQUIRED_CRYPTO_FIELDS.find((f) => {
    const v = parsed[f];
    return typeof v !== 'string' || !v;
  });

const KNOWN_PROTECTIONS: readonly unknown[] = Object.values(BackupProtection);

const versionOf = (parsed: Partial<BackupPayload>): number =>
  typeof parsed.version === 'number' ? parsed.version : 0;

/** Version 1 says how it is protected with `encrypted` alone, version 2 with
 *  `protection`. Null for a version or a protection this app doesn't know. */
const protectionOf = (parsed: Partial<BackupPayload>): BackupProtection | null => {
  const version = versionOf(parsed);
  if (version > CURRENT_BACKUP_VERSION) return null;
  if (version < CURRENT_BACKUP_VERSION) {
    return parsed.encrypted === true ? BackupProtection.Password : BackupProtection.None;
  }
  return KNOWN_PROTECTIONS.includes(parsed.protection)
    ? (parsed.protection as BackupProtection)
    : null;
};

const hasKnownKeyMethod = (parsed: Partial<EncryptedBackupPayload>): boolean => {
  if (parsed.cipher !== CIPHER) return false;
  const { kdf } = parsed;
  /** Every version-1 file this app wrote names its key method, but version 1 never
   *  checked it, so a version-1 file without one still restores as before. */
  if (kdf === undefined) return versionOf(parsed) < CURRENT_BACKUP_VERSION;
  return (
    kdf.name === KDF_PARAMS.name &&
    kdf.iterations === KDF_PARAMS.iterations &&
    kdf.digest === KDF_PARAMS.digest &&
    kdf.keyLen === KDF_PARAMS.keyLen
  );
};

const isFromNewerApp = (parsed: Partial<BackupPayload>): boolean => {
  const protection = protectionOf(parsed);
  if (protection === null) return true;
  if (protection === BackupProtection.None) return false;
  return !hasKnownKeyMethod(parsed as Partial<EncryptedBackupPayload>);
};

const parseObject = (raw: string): Partial<BackupPayload> | null => {
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Partial<BackupPayload>) : null;
  } catch {
    return null;
  }
};

/** True when a newer app wrote the file: restore says so, and never asks for a
 *  password or tries to decrypt it. Unparseable content isn't "newer"; callers
 *  already treat it as no backup. */
export const needsNewerVersion = (raw: string): boolean => {
  const parsed = parseObject(raw);
  return parsed !== null && isFromNewerApp(parsed);
};

export const isEncryptedBackup = (raw: string): boolean => {
  const parsed = parseObject(raw);
  return parsed !== null && protectionOf(parsed) === BackupProtection.Password;
};

export const parseBackupMetadata = (raw: string): BackupMetadata | null => {
  const parsed = parseObject(raw);
  if (!parsed) return null;
  if (typeof parsed.walletIdentifier !== 'string' || !parsed.walletIdentifier) {
    return null;
  }
  return {
    version: versionOf(parsed),
    walletIdentifier: parsed.walletIdentifier,
    lightningAddress: parsed.lightningAddress,
    createdAt: typeof parsed.createdAt === 'number' ? parsed.createdAt : 0,
    encrypted: parsed.encrypted === true,
    protection: protectionOf(parsed),
  };
};

const assertReadable = (parsed: Partial<BackupPayload>): void => {
  if (isFromNewerApp(parsed)) {
    throw new BackupPayloadError(
      BackupPayloadErrorReason.NeedsNewerVersion,
      `Backup needs a newer app (version ${versionOf(parsed)})`,
    );
  }
};

export const parseBackupPayload = (raw: string): { mnemonic: string } => {
  const parsed = JSON.parse(raw) as BackupPayload;
  assertReadable(parsed);

  if (protectionOf(parsed) === BackupProtection.Password) {
    throw new BackupPayloadError(
      BackupPayloadErrorReason.EncryptedRequiresPassword,
      'Encrypted payload requires password — use parseEncryptedBackupPayload',
    );
  }

  return { mnemonic: ensureValidMnemonic((parsed as PlainBackupPayload).mnemonic) };
};

export const parseEncryptedBackupPayload = (
  raw: string,
  password: string,
): { mnemonic: string } => {
  const parsed = JSON.parse(raw) as BackupPayload;
  assertReadable(parsed);

  if (protectionOf(parsed) === BackupProtection.None) {
    return { mnemonic: ensureValidMnemonic((parsed as PlainBackupPayload).mnemonic) };
  }

  const encrypted = parsed as EncryptedBackupPayload;
  const missingField = findMissingCryptoField(encrypted);
  if (missingField) {
    throw new BackupPayloadError(
      BackupPayloadErrorReason.MissingCryptoFields,
      `Encrypted payload missing or empty field: ${missingField}`,
    );
  }

  const { key } = deriveKeyFromPassword(
    passwordForVersion(password, encrypted.version),
    encrypted.salt,
  );

  let mnemonic: string;
  try {
    mnemonic = decryptAesGcm({ data: encrypted.data, key, iv: encrypted.iv });
  } catch (err) {
    throw new BackupPayloadError(
      BackupPayloadErrorReason.WrongPassword,
      `AES-GCM decrypt failed: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  return { mnemonic: ensureValidMnemonic(mnemonic) };
};
