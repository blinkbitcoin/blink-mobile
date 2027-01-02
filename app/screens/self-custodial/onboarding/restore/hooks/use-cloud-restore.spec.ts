import { useCloudRestore } from '@app/screens/self-custodial/onboarding/restore/hooks/use-cloud-restore';
import { it } from '@jest/globals';
import { act, renderHook, waitFor } from '@testing-library/react-native';

const mockListBackups = jest.fn();
const mockDownloadById = jest.fn();
const mockRequestRestore = jest.fn();
const mockRecordError = jest.fn();

const mockResolveErrorMessage = jest.fn((reason: string) => `Resolved message for ${reason}`);

jest.mock('@app/hooks', () => ({
  useAppConfig: () => ({
    appConfig: { blinkInstance: { name: 'Main' } },
  }),
}));

jest.mock('@app/screens/self-custodial/onboarding/hooks/use-platform-cloud-backup', () => ({
  usePlatformCloudBackup: () => ({
    listBackups: mockListBackups,
    downloadById: mockDownloadById,
    resolveErrorMessage: mockResolveErrorMessage,
    loading: false,
  }),
}));

jest.mock('@app/config/appinfo', () => ({
  getCloudBackupFilenamePrefix: (name: string) => `blink-spark-backup-${name.toLowerCase()}-`,
}));

jest.mock('@app/utils/backup-payload', () => {
  const actual = jest.requireActual('@app/utils/backup-payload');
  return {
    ...actual,
    isEncryptedBackup: (content: string) => {
      try {
        return JSON.parse(content)?.encrypted === true;
      } catch {
        return false;
      }
    },
    parseBackupPayload: (content: string) => {
      const parsed = JSON.parse(content) as { mnemonic: string };
      return { mnemonic: parsed.mnemonic };
    },
    parseBackupMetadata: (content: string) => {
      try {
        const parsed = JSON.parse(content) as {
          version?: number;
          walletIdentifier?: string;
          lightningAddress?: string;
          encrypted?: boolean;
          createdAt?: number;
        };
        if (typeof parsed.walletIdentifier !== 'string' || !parsed.walletIdentifier) {
          return null;
        }
        return {
          version: parsed.version ?? 1,
          walletIdentifier: parsed.walletIdentifier,
          lightningAddress: parsed.lightningAddress,
          createdAt: parsed.createdAt ?? 0,
          encrypted: parsed.encrypted === true,
        };
      } catch {
        return null;
      }
    },
    parseEncryptedBackupPayload: jest.fn((content: string, _password: string) => {
      const parsed = JSON.parse(content) as { mnemonic: string };
      return { mnemonic: parsed.mnemonic };
    }),
  };
});

const { BackupPayloadError, BackupPayloadErrorReason } = jest.requireActual(
  '@app/utils/backup-payload',
) as typeof import('@app/utils/backup-payload');

jest.mock('@app/screens/self-custodial/onboarding/restore/hooks/use-restore-wallet', () => ({
  RestoreWalletStatus: { Idle: 'idle', Restoring: 'restoring', Error: 'error' },
  useRestoreWallet: () => ({
    status: 'idle',
    requestRestore: mockRequestRestore,
  }),
}));

jest.mock('@react-native-firebase/crashlytics', () =>
  jest.requireActual('@mocks/firebase-modular').fromNamespaced('getCrashlytics', () => ({
    recordError: (...args: Error[]) => mockRecordError(...args),
    log: jest.fn(),
  })),
);

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      RestoreScreen: {
        wrongPassword: () => 'Wrong password',
      },
    },
  }),
}));

const buildPlainBackup = (walletIdentifier: string, mnemonic: string) =>
  JSON.stringify({
    version: 1,
    walletIdentifier,
    encrypted: false,
    mnemonic,
  });

const buildEncryptedBackup = (walletIdentifier: string, mnemonic: string) =>
  JSON.stringify({
    version: 1,
    walletIdentifier,
    encrypted: true,
    cipher: 'AES-128-GCM',
    mnemonic,
    data: 'enc',
    iv: 'iv',
    salt: 'salt',
  });

beforeEach(() => {
  jest.clearAllMocks();
  mockRequestRestore.mockResolvedValue(undefined);
});

// eslint-disable-next-line max-lines-per-function
describe('useCloudRestore', () => {
  it('shows not-found when no backups are listed', async () => {
    mockListBackups.mockResolvedValue({
      success: true,
      entries: [],
      accessToken: 'token',
    });

    const { result } = await renderHook(() => useCloudRestore());

    await waitFor(() => {
      expect(result.current.isNotFound).toBe(true);
    });
  });

  it('hands the only backup to the terms when it is unencrypted', async () => {
    mockListBackups.mockResolvedValue({
      success: true,
      entries: [{ id: 'file-1', name: 'blink-spark-backup-main-pubkey1.json' }],
      accessToken: 'token',
    });
    mockDownloadById.mockResolvedValue({
      success: true,
      content: buildPlainBackup('pubkey1', 'word1 word2 word3'),
    });

    await renderHook(() => useCloudRestore());

    await waitFor(() => {
      expect(mockRequestRestore).toHaveBeenCalledWith('word1 word2 word3', 'cloud');
    });
  });

  it('shows password step when only one backup exists and it is encrypted', async () => {
    mockListBackups.mockResolvedValue({
      success: true,
      entries: [{ id: 'file-1', name: 'blink-spark-backup-main-pubkey1.json' }],
      accessToken: 'token',
    });
    mockDownloadById.mockResolvedValue({
      success: true,
      content: buildEncryptedBackup('pubkey1', 'decrypted words'),
    });

    const { result } = await renderHook(() => useCloudRestore());

    await waitFor(() => {
      expect(result.current.isPassword).toBe(true);
    });
  });

  it('shows picker when multiple valid backups exist', async () => {
    mockListBackups.mockResolvedValue({
      success: true,
      entries: [
        { id: 'file-1', name: 'blink-spark-backup-main-pubkey1.json' },
        { id: 'file-2', name: 'blink-spark-backup-main-pubkey2.json' },
      ],
      accessToken: 'token',
    });
    mockDownloadById.mockImplementation((fileId: string) => {
      if (fileId === 'file-1') {
        return Promise.resolve({
          success: true,
          content: buildPlainBackup('pubkey1', 'words 1'),
        });
      }
      return Promise.resolve({
        success: true,
        content: buildPlainBackup('pubkey2', 'words 2'),
      });
    });

    const { result } = await renderHook(() => useCloudRestore());

    await waitFor(() => {
      expect(result.current.isPicker).toBe(true);
    });
    expect(result.current.entries).toHaveLength(2);
    expect(result.current.entries[0].metadata.walletIdentifier).toBe('pubkey1');
    expect(result.current.entries[1].metadata.walletIdentifier).toBe('pubkey2');
  });

  it('skips entries that fail to download or parse', async () => {
    mockListBackups.mockResolvedValue({
      success: true,
      entries: [
        { id: 'file-1', name: 'blink-spark-backup-main-pubkey1.json' },
        { id: 'file-2', name: 'blink-spark-backup-main-bad.json' },
      ],
      accessToken: 'token',
    });
    mockDownloadById.mockImplementation((fileId: string) => {
      if (fileId === 'file-1') {
        return Promise.resolve({
          success: true,
          content: buildPlainBackup('pubkey1', 'words 1'),
        });
      }
      return Promise.resolve({
        success: true,
        content: 'garbage{',
      });
    });

    await renderHook(() => useCloudRestore());

    await waitFor(() => {
      expect(mockRequestRestore).toHaveBeenCalledWith('words 1', 'cloud');
    });
  });

  it("falls to NotFound when the single download returns reason='not-found'", async () => {
    mockListBackups.mockResolvedValue({
      success: true,
      entries: [{ id: 'file-1', name: 'blink-spark-backup-main-pubkey1.json' }],
      accessToken: 'token',
    });
    mockDownloadById.mockResolvedValue({
      success: false,
      reason: 'not-found',
    });

    const { result } = await renderHook(() => useCloudRestore());

    await waitFor(() => {
      expect(result.current.isNotFound).toBe(true);
    });
  });

  it('falls to Error (not NotFound) when the single download fails with auth', async () => {
    mockListBackups.mockResolvedValue({
      success: true,
      entries: [{ id: 'file-1', name: 'blink-spark-backup-main-pubkey1.json' }],
      accessToken: 'token',
    });
    mockDownloadById.mockResolvedValue({
      success: false,
      reason: 'auth',
    });

    const { result } = await renderHook(() => useCloudRestore());

    await waitFor(() => {
      expect(result.current.hasError).toBe(true);
    });
    expect(result.current.isNotFound).toBe(false);
  });

  it('falls to Error (not NotFound) when the single download fails with transient', async () => {
    mockListBackups.mockResolvedValue({
      success: true,
      entries: [{ id: 'file-1', name: 'blink-spark-backup-main-pubkey1.json' }],
      accessToken: 'token',
    });
    mockDownloadById.mockResolvedValue({
      success: false,
      reason: 'transient',
    });

    const { result } = await renderHook(() => useCloudRestore());

    await waitFor(() => {
      expect(result.current.hasError).toBe(true);
    });
    expect(result.current.isNotFound).toBe(false);
  });

  it('falls to Error (not NotFound) when the single download fails with unknown', async () => {
    mockListBackups.mockResolvedValue({
      success: true,
      entries: [{ id: 'file-1', name: 'blink-spark-backup-main-pubkey1.json' }],
      accessToken: 'token',
    });
    mockDownloadById.mockResolvedValue({
      success: false,
      reason: 'unknown',
    });

    const { result } = await renderHook(() => useCloudRestore());

    await waitFor(() => {
      expect(result.current.hasError).toBe(true);
    });
    expect(result.current.isNotFound).toBe(false);
  });

  it('falls to Error in the picker flow when ALL per-file downloads fail with non-not-found reasons', async () => {
    mockListBackups.mockResolvedValue({
      success: true,
      entries: [
        { id: 'file-1', name: 'blink-spark-backup-main-pubkey1.json' },
        { id: 'file-2', name: 'blink-spark-backup-main-pubkey2.json' },
      ],
      accessToken: 'token',
    });
    mockDownloadById.mockResolvedValue({ success: false, reason: 'transient' });

    const { result } = await renderHook(() => useCloudRestore());

    await waitFor(() => {
      expect(result.current.hasError).toBe(true);
    });
    expect(result.current.isNotFound).toBe(false);
  });

  it('falls to NotFound only when ALL per-file downloads return not-found', async () => {
    mockListBackups.mockResolvedValue({
      success: true,
      entries: [
        { id: 'file-1', name: 'blink-spark-backup-main-pubkey1.json' },
        { id: 'file-2', name: 'blink-spark-backup-main-pubkey2.json' },
      ],
      accessToken: 'token',
    });
    mockDownloadById.mockResolvedValue({ success: false, reason: 'not-found' });

    const { result } = await renderHook(() => useCloudRestore());

    await waitFor(() => {
      expect(result.current.isNotFound).toBe(true);
    });
  });

  it('falls to Error when a per-file download mixes not-found with a non-not-found failure', async () => {
    mockListBackups.mockResolvedValue({
      success: true,
      entries: [
        { id: 'file-1', name: 'blink-spark-backup-main-pubkey1.json' },
        { id: 'file-2', name: 'blink-spark-backup-main-pubkey2.json' },
      ],
      accessToken: 'token',
    });
    mockDownloadById.mockImplementation((fileId: string) =>
      Promise.resolve({
        success: false,
        reason: fileId === 'file-1' ? 'not-found' : 'auth',
      }),
    );

    const { result } = await renderHook(() => useCloudRestore());

    await waitFor(() => {
      expect(result.current.hasError).toBe(true);
    });
    expect(result.current.isNotFound).toBe(false);
  });

  it('falls to NotFound when ALL per-file downloads succeed but metadata fails to parse', async () => {
    mockListBackups.mockResolvedValue({
      success: true,
      entries: [
        { id: 'file-1', name: 'blink-spark-backup-main-pubkey1.json' },
        { id: 'file-2', name: 'blink-spark-backup-main-pubkey2.json' },
      ],
      accessToken: 'token',
    });
    mockDownloadById.mockResolvedValue({
      success: true,
      content: 'garbage{',
    });

    const { result } = await renderHook(() => useCloudRestore());

    await waitFor(() => {
      expect(result.current.isNotFound).toBe(true);
    });
    expect(result.current.hasError).toBe(false);
  });

  it('falls to NotFound on single-file path when downloaded content fails parseBackupMetadata', async () => {
    mockListBackups.mockResolvedValue({
      success: true,
      entries: [{ id: 'file-1', name: 'blink-spark-backup-main-pubkey1.json' }],
      accessToken: 'token',
    });
    mockDownloadById.mockResolvedValue({
      success: true,
      content: 'garbage{',
    });

    const { result } = await renderHook(() => useCloudRestore());

    await waitFor(() => {
      expect(result.current.isNotFound).toBe(true);
    });
    expect(result.current.hasError).toBe(false);
    expect(mockRequestRestore).not.toHaveBeenCalled();
  });

  it('does not call restore on single-file path when content lacks walletIdentifier', async () => {
    mockListBackups.mockResolvedValue({
      success: true,
      entries: [{ id: 'file-1', name: 'blink-spark-backup-main-pubkey1.json' }],
      accessToken: 'token',
    });
    mockDownloadById.mockResolvedValue({
      success: true,
      content: JSON.stringify({ version: 1, mnemonic: 'words but no identifier' }),
    });

    const { result } = await renderHook(() => useCloudRestore());

    await waitFor(() => {
      expect(result.current.isNotFound).toBe(true);
    });
    expect(mockRequestRestore).not.toHaveBeenCalled();
  });

  it('proceeds with the backup on single-file path when metadata parses successfully', async () => {
    mockListBackups.mockResolvedValue({
      success: true,
      entries: [{ id: 'file-1', name: 'blink-spark-backup-main-pubkey1.json' }],
      accessToken: 'token',
    });
    mockDownloadById.mockResolvedValue({
      success: true,
      content: buildPlainBackup('pubkey1', 'valid words'),
    });

    await renderHook(() => useCloudRestore());

    await waitFor(() => {
      expect(mockRequestRestore).toHaveBeenCalledWith('valid words', 'cloud');
    });
  });

  it('reports per-file exceptions to crashlytics during picker assembly', async () => {
    mockListBackups.mockResolvedValue({
      success: true,
      entries: [
        { id: 'file-1', name: 'blink-spark-backup-main-pubkey1.json' },
        { id: 'file-2', name: 'blink-spark-backup-main-pubkey2.json' },
      ],
      accessToken: 'token',
    });
    mockDownloadById.mockImplementation((fileId: string) => {
      if (fileId === 'file-1') {
        return Promise.resolve({
          success: true,
          content: buildPlainBackup('pubkey1', 'words 1'),
        });
      }
      return Promise.reject(new Error('boom'));
    });

    const { result } = await renderHook(() => useCloudRestore());

    await waitFor(() => {
      expect(mockRecordError).toHaveBeenCalled();
    });
    // The successful file still drives a single-success path → auto-restore.
    expect(result.current.hasError).toBe(false);
  });

  it('decrypts encrypted backup with correct password', async () => {
    mockListBackups.mockResolvedValue({
      success: true,
      entries: [{ id: 'file-1', name: 'blink-spark-backup-main-pubkey1.json' }],
      accessToken: 'token',
    });
    mockDownloadById.mockResolvedValue({
      success: true,
      content: buildEncryptedBackup('pubkey1', 'decrypted words'),
    });

    const { result } = await renderHook(() => useCloudRestore());

    await waitFor(() => {
      expect(result.current.isPassword).toBe(true);
    });

    await act(async () => {
      await result.current.handleDecrypt();
    });

    expect(mockRequestRestore).toHaveBeenCalledWith('decrypted words', 'cloud');
  });

  it("shows password error only when the decrypt failure is reason='wrong-password'", async () => {
    const mockParseEncrypted = jest.requireMock(
      '@app/utils/backup-payload',
    ).parseEncryptedBackupPayload;
    mockParseEncrypted.mockImplementationOnce(() => {
      throw new BackupPayloadError(
        BackupPayloadErrorReason.WrongPassword,
        'AES-GCM decrypt failed: auth tag mismatch',
      );
    });

    mockListBackups.mockResolvedValue({
      success: true,
      entries: [{ id: 'file-1', name: 'blink-spark-backup-main-pubkey1.json' }],
      accessToken: 'token',
    });
    mockDownloadById.mockResolvedValue({
      success: true,
      content: buildEncryptedBackup('pubkey1', 'decrypted words'),
    });

    const { result } = await renderHook(() => useCloudRestore());

    await waitFor(() => {
      expect(result.current.isPassword).toBe(true);
    });

    await act(async () => {
      await result.current.handleDecrypt();
    });

    expect(result.current.passwordError).toBe('Wrong password');
    expect(result.current.hasError).toBe(false);
    expect(mockRecordError).not.toHaveBeenCalled();
  });

  it("falls to Error (not wrong-password) when decrypt fails with reason='missing-crypto-fields'", async () => {
    const mockParseEncrypted = jest.requireMock(
      '@app/utils/backup-payload',
    ).parseEncryptedBackupPayload;
    mockParseEncrypted.mockImplementationOnce(() => {
      throw new BackupPayloadError(
        BackupPayloadErrorReason.MissingCryptoFields,
        'Encrypted payload missing salt, iv, or data',
      );
    });

    mockListBackups.mockResolvedValue({
      success: true,
      entries: [{ id: 'file-1', name: 'blink-spark-backup-main-pubkey1.json' }],
      accessToken: 'token',
    });
    mockDownloadById.mockResolvedValue({
      success: true,
      content: buildEncryptedBackup('pubkey1', 'x'),
    });

    const { result } = await renderHook(() => useCloudRestore());

    await waitFor(() => {
      expect(result.current.isPassword).toBe(true);
    });

    await act(async () => {
      await result.current.handleDecrypt();
    });

    expect(result.current.hasError).toBe(true);
    expect(result.current.passwordError).toBeNull();
    expect(mockRecordError).toHaveBeenCalled();
  });

  describe('a backup written by a newer app', () => {
    const newerBackups: readonly [string, Record<string, unknown>][] = [
      ['an unknown version', { version: 3, encrypted: false, mnemonic: 'words' }],
      [
        'an unknown protection',
        { version: 2, protection: 'passkey', data: 'enc', iv: 'iv', salt: 'salt' },
      ],
      [
        'an unknown cipher',
        {
          version: 1,
          encrypted: true,
          cipher: 'AES-256-CBC',
          data: 'enc',
          iv: 'iv',
          salt: 'salt',
        },
      ],
      [
        'an unknown key method',
        {
          version: 2,
          protection: 'password',
          encrypted: true,
          cipher: 'AES-128-GCM',
          kdf: { name: 'argon2id', iterations: 3, digest: 'SHA-256', keyLen: 16 },
          data: 'enc',
          iv: 'iv',
          salt: 'salt',
        },
      ],
    ];

    it.each(newerBackups)(
      'with %s asks for no password and decrypts nothing',
      async (_label, fields) => {
        mockListBackups.mockResolvedValue({
          success: true,
          entries: [{ id: 'file-1', name: 'blink-spark-backup-main-pubkey1.json' }],
          accessToken: 'token',
        });
        mockDownloadById.mockResolvedValue({
          success: true,
          content: JSON.stringify({ walletIdentifier: 'pubkey1', ...fields }),
        });

        const { result } = await renderHook(() => useCloudRestore());

        await waitFor(() => {
          expect(result.current.isNeedsNewerVersion).toBe(true);
        });

        const mockParseEncrypted = jest.requireMock(
          '@app/utils/backup-payload',
        ).parseEncryptedBackupPayload;
        expect(result.current.isPassword).toBe(false);
        expect(result.current.hasError).toBe(true);
        expect(mockParseEncrypted).not.toHaveBeenCalled();
        expect(mockRequestRestore).not.toHaveBeenCalled();
      },
    );

    it('is refused when picked from several backups', async () => {
      mockListBackups.mockResolvedValue({
        success: true,
        entries: [
          { id: 'file-1', name: 'blink-spark-backup-main-pubkey1.json' },
          { id: 'file-2', name: 'blink-spark-backup-main-pubkey2.json' },
        ],
        accessToken: 'token',
      });
      mockDownloadById.mockImplementation(async (fileId: string) => ({
        success: true,
        content:
          fileId === 'file-1'
            ? JSON.stringify({ version: 3, walletIdentifier: 'pubkey1' })
            : buildPlainBackup('pubkey2', 'words two'),
      }));

      const { result } = await renderHook(() => useCloudRestore());

      await waitFor(() => {
        expect(result.current.isPicker).toBe(true);
      });

      await act(async () => {
        await result.current.handlePick(result.current.entries[0]);
      });

      expect(result.current.isNeedsNewerVersion).toBe(true);
      expect(mockRequestRestore).not.toHaveBeenCalled();
    });
  });

  it("falls to Error (not wrong-password) when decrypt fails with reason='invalid-mnemonic'", async () => {
    const mockParseEncrypted = jest.requireMock(
      '@app/utils/backup-payload',
    ).parseEncryptedBackupPayload;
    mockParseEncrypted.mockImplementationOnce(() => {
      throw new BackupPayloadError(
        BackupPayloadErrorReason.InvalidMnemonic,
        'Backup payload yielded empty or non-string mnemonic',
      );
    });

    mockListBackups.mockResolvedValue({
      success: true,
      entries: [{ id: 'file-1', name: 'blink-spark-backup-main-pubkey1.json' }],
      accessToken: 'token',
    });
    mockDownloadById.mockResolvedValue({
      success: true,
      content: buildEncryptedBackup('pubkey1', 'x'),
    });

    const { result } = await renderHook(() => useCloudRestore());

    await waitFor(() => {
      expect(result.current.isPassword).toBe(true);
    });

    await act(async () => {
      await result.current.handleDecrypt();
    });

    expect(result.current.hasError).toBe(true);
    expect(result.current.passwordError).toBeNull();
  });

  it("does not classify a restore-side failure as 'wrong password' after a successful decrypt", async () => {
    mockListBackups.mockResolvedValue({
      success: true,
      entries: [{ id: 'file-1', name: 'blink-spark-backup-main-pubkey1.json' }],
      accessToken: 'token',
    });
    mockDownloadById.mockResolvedValue({
      success: true,
      content: buildEncryptedBackup('pubkey1', 'decrypted words'),
    });
    mockRequestRestore.mockRejectedValueOnce(new Error('Wallet restore failed'));

    const { result } = await renderHook(() => useCloudRestore());

    await waitFor(() => {
      expect(result.current.isPassword).toBe(true);
    });

    await act(async () => {
      await result.current.handleDecrypt();
    });

    expect(result.current.passwordError).toBeNull();
  });

  it('does not fire loadCloudBackups twice on rerender', async () => {
    mockListBackups.mockResolvedValue({
      success: true,
      entries: [{ id: 'file-1', name: 'blink-spark-backup-main-pubkey1.json' }],
      accessToken: 'token',
    });
    mockDownloadById.mockResolvedValue({
      success: true,
      content: buildPlainBackup('pubkey1', 'word1 word2 word3'),
    });

    const { rerender } = await renderHook(() => useCloudRestore());

    await waitFor(() => {
      expect(mockRequestRestore).toHaveBeenCalledTimes(1);
    });

    rerender({});

    expect(mockListBackups).toHaveBeenCalledTimes(1);
  });

  it('reports list errors to crashlytics and shows error step', async () => {
    mockListBackups.mockRejectedValue(new Error('sign-in failed'));

    const { result } = await renderHook(() => useCloudRestore());

    await waitFor(() => {
      expect(mockRecordError).toHaveBeenCalled();
    });
    expect(result.current.hasError).toBe(true);
  });

  it('handlePick downloads and restores the selected entry', async () => {
    mockListBackups.mockResolvedValue({
      success: true,
      entries: [
        { id: 'file-1', name: 'blink-spark-backup-main-pubkey1.json' },
        { id: 'file-2', name: 'blink-spark-backup-main-pubkey2.json' },
      ],
      accessToken: 'token',
    });
    mockDownloadById.mockImplementation((fileId: string) => {
      if (fileId === 'file-1') {
        return Promise.resolve({
          success: true,
          content: buildPlainBackup('pubkey1', 'words 1'),
        });
      }
      return Promise.resolve({
        success: true,
        content: buildPlainBackup('pubkey2', 'words 2'),
      });
    });

    const { result } = await renderHook(() => useCloudRestore());

    await waitFor(() => {
      expect(result.current.isPicker).toBe(true);
    });

    const targetEntry = result.current.entries.find(
      (e) => e.metadata.walletIdentifier === 'pubkey2',
    );
    expect(targetEntry).toBeDefined();

    await waitFor(async () => {
      if (targetEntry) await result.current.handlePick(targetEntry);
    });

    expect(mockRequestRestore).toHaveBeenCalledWith('words 2', 'cloud');
  });

  /** A download can refresh a revoked token mid-flight; the next pick must reuse the fresh one
   *  instead of starting from the dead token listBackups captured. */
  it('reuses a token refreshed during picker assembly for the next pick', async () => {
    mockListBackups.mockResolvedValue({
      success: true,
      entries: [
        { id: 'file-1', name: 'blink-spark-backup-main-pubkey1.json' },
        { id: 'file-2', name: 'blink-spark-backup-main-pubkey2.json' },
      ],
      accessToken: 'list-token',
    });
    mockDownloadById.mockImplementation((fileId: string) =>
      Promise.resolve({
        success: true,
        content: buildPlainBackup(fileId === 'file-1' ? 'pubkey1' : 'pubkey2', 'words'),
        accessToken: 'refreshed-token',
      }),
    );

    const { result } = await renderHook(() => useCloudRestore());

    await waitFor(() => {
      expect(result.current.isPicker).toBe(true);
    });

    await act(async () => {
      await result.current.handlePick(result.current.entries[0]);
    });

    expect(mockDownloadById).toHaveBeenLastCalledWith(
      result.current.entries[0].fileId,
      'refreshed-token',
    );
  });

  it('handleDecrypt does nothing when no backup was downloaded', async () => {
    mockListBackups.mockResolvedValue({
      success: true,
      entries: [],
      accessToken: 'token',
    });

    const { result } = await renderHook(() => useCloudRestore());

    await waitFor(() => {
      expect(result.current.isNotFound).toBe(true);
    });

    await act(async () => {
      await result.current.handleDecrypt();
    });

    expect(mockRequestRestore).not.toHaveBeenCalled();
    expect(result.current.passwordError).toBeNull();
  });

  it('handlePick reports instead of downloading when no access token was captured', async () => {
    mockListBackups.mockResolvedValue({ success: false, reason: 'auth' });

    const { result } = await renderHook(() => useCloudRestore());

    await waitFor(() => {
      expect(result.current.hasError).toBe(true);
    });
    mockRecordError.mockClear();

    await act(async () => {
      await result.current.handlePick({
        fileId: 'file-1',
        metadata: {
          version: 1,
          walletIdentifier: 'pubkey1',
          createdAt: 0,
          encrypted: false,
          protection: 'none',
        },
      });
    });

    expect(mockDownloadById).not.toHaveBeenCalled();
    expect(mockRecordError).toHaveBeenCalled();
    expect(result.current.hasError).toBe(true);
  });

  it('handlePick reports a thrown download to crashlytics', async () => {
    mockListBackups.mockResolvedValue({
      success: true,
      entries: [
        { id: 'file-1', name: 'blink-spark-backup-main-pubkey1.json' },
        { id: 'file-2', name: 'blink-spark-backup-main-pubkey2.json' },
      ],
      accessToken: 'token',
    });
    mockDownloadById.mockImplementation((fileId: string) =>
      Promise.resolve({
        success: true,
        content: buildPlainBackup(fileId === 'file-1' ? 'pubkey1' : 'pubkey2', 'words'),
      }),
    );

    const { result } = await renderHook(() => useCloudRestore());

    await waitFor(() => {
      expect(result.current.isPicker).toBe(true);
    });

    mockDownloadById.mockRejectedValue(new Error('boom'));
    await act(async () => {
      await result.current.handlePick(result.current.entries[0]);
    });

    expect(mockRecordError).toHaveBeenCalled();
    expect(result.current.hasError).toBe(true);
    expect(result.current.errorMessage).toBeNull();
  });
});

describe('useCloudRestore error message', () => {
  const listBackupsFailing = (reason: string) => {
    mockListBackups.mockResolvedValue({ success: false, reason });
  };

  it('resolves a message for a reason that lands on the error step', async () => {
    listBackupsFailing('permission-denied');

    const { result } = await renderHook(() => useCloudRestore());

    await waitFor(() => {
      expect(result.current.hasError).toBe(true);
    });
    expect(mockResolveErrorMessage).toHaveBeenCalledWith('permission-denied', expect.anything());
    expect(result.current.errorMessage).toBe('Resolved message for permission-denied');
  });

  it('goes to the cancelled step without an error when sign-in is cancelled', async () => {
    listBackupsFailing('cancelled');

    const { result } = await renderHook(() => useCloudRestore());

    await waitFor(() => {
      expect(result.current.isCancelled).toBe(true);
    });
    expect(result.current.hasError).toBe(false);
    expect(result.current.errorMessage).toBeNull();
    expect(mockResolveErrorMessage).not.toHaveBeenCalled();
  });

  it('leaves the message empty when the reason lands on not-found', async () => {
    listBackupsFailing('not-found');

    const { result } = await renderHook(() => useCloudRestore());

    await waitFor(() => {
      expect(result.current.isNotFound).toBe(true);
    });
    expect(result.current.errorMessage).toBeNull();
    expect(mockResolveErrorMessage).not.toHaveBeenCalled();
  });

  it('resolves a message when the only backup fails to download', async () => {
    mockListBackups.mockResolvedValue({
      success: true,
      entries: [{ id: 'file-1', name: 'blink-spark-backup-main-pubkey1.json' }],
      accessToken: 'token',
    });
    mockDownloadById.mockResolvedValue({ success: false, reason: 'auth' });

    const { result } = await renderHook(() => useCloudRestore());

    await waitFor(() => {
      expect(result.current.hasError).toBe(true);
    });
    expect(result.current.errorMessage).toBe('Resolved message for auth');
  });

  it('resolves a message from the first failure when every backup fails to download', async () => {
    mockListBackups.mockResolvedValue({
      success: true,
      entries: [
        { id: 'file-1', name: 'blink-spark-backup-main-pubkey1.json' },
        { id: 'file-2', name: 'blink-spark-backup-main-pubkey2.json' },
      ],
      accessToken: 'token',
    });
    mockDownloadById.mockResolvedValue({ success: false, reason: 'transient' });

    const { result } = await renderHook(() => useCloudRestore());

    await waitFor(() => {
      expect(result.current.hasError).toBe(true);
    });
    expect(result.current.errorMessage).toBe('Resolved message for transient');
  });

  /** An unknown failure surfaces only after sign-in has already succeeded, so the error step
   *  stays blank rather than misdirecting the user to a sign-in remedy. */
  it('leaves the message empty when every per-file download throws', async () => {
    mockListBackups.mockResolvedValue({
      success: true,
      entries: [
        { id: 'file-1', name: 'blink-spark-backup-main-pubkey1.json' },
        { id: 'file-2', name: 'blink-spark-backup-main-pubkey2.json' },
      ],
      accessToken: 'token',
    });
    mockDownloadById.mockRejectedValue(new Error('boom'));

    const { result } = await renderHook(() => useCloudRestore());

    await waitFor(() => {
      expect(result.current.hasError).toBe(true);
    });
    expect(result.current.errorMessage).toBeNull();
    expect(mockResolveErrorMessage).not.toHaveBeenCalled();
  });

  it('keeps the message empty when every backup is missing', async () => {
    mockListBackups.mockResolvedValue({
      success: true,
      entries: [
        { id: 'file-1', name: 'blink-spark-backup-main-pubkey1.json' },
        { id: 'file-2', name: 'blink-spark-backup-main-pubkey2.json' },
      ],
      accessToken: 'token',
    });
    mockDownloadById.mockResolvedValue({ success: false, reason: 'not-found' });

    const { result } = await renderHook(() => useCloudRestore());

    await waitFor(() => {
      expect(result.current.isNotFound).toBe(true);
    });
    expect(result.current.errorMessage).toBeNull();
  });

  it('resolves a message when the picked backup fails to download', async () => {
    mockListBackups.mockResolvedValue({
      success: true,
      entries: [
        { id: 'file-1', name: 'blink-spark-backup-main-pubkey1.json' },
        { id: 'file-2', name: 'blink-spark-backup-main-pubkey2.json' },
      ],
      accessToken: 'token',
    });
    mockDownloadById.mockImplementation((fileId: string) =>
      Promise.resolve({
        success: true,
        content: buildPlainBackup(fileId === 'file-1' ? 'pubkey1' : 'pubkey2', 'words 1'),
      }),
    );

    const { result } = await renderHook(() => useCloudRestore());

    await waitFor(() => {
      expect(result.current.isPicker).toBe(true);
    });

    mockDownloadById.mockResolvedValue({ success: false, reason: 'permission-denied' });
    await act(async () => {
      await result.current.handlePick(result.current.entries[0]);
    });

    expect(result.current.errorMessage).toBe('Resolved message for permission-denied');
  });

  it('clears the message when the user retries', async () => {
    listBackupsFailing('permission-denied');

    const { result } = await renderHook(() => useCloudRestore());

    await waitFor(() => {
      expect(result.current.errorMessage).not.toBeNull();
    });

    mockListBackups.mockResolvedValue({
      success: true,
      entries: [],
      accessToken: 'token',
    });
    await act(async () => {
      await result.current.loadCloudBackups();
    });

    expect(result.current.errorMessage).toBeNull();
    expect(result.current.isNotFound).toBe(true);
  });
});

/** The terms open over this screen once a backup's phrase is handed to them; backing out
 *  of them must land on something to pick, not on the spinner the download left behind. */
describe('useCloudRestore after the handoff to the terms', () => {
  it('offers the only backup as a pick once it is handed to the terms', async () => {
    mockListBackups.mockResolvedValue({
      success: true,
      entries: [{ id: 'file-1', name: 'blink-spark-backup-main-pubkey1.json' }],
      accessToken: 'token',
    });
    mockDownloadById.mockResolvedValue({
      success: true,
      content: buildPlainBackup('pubkey1', 'word1 word2 word3'),
    });

    const { result } = await renderHook(() => useCloudRestore());

    await waitFor(() => {
      expect(result.current.isPicker).toBe(true);
    });
    expect(result.current.isLoading).toBe(false);
    expect(result.current.entries).toEqual([expect.objectContaining({ fileId: 'file-1' })]);
  });

  it('offers the backup as a pick, not the password form, once a decrypted phrase is handed to the terms', async () => {
    mockListBackups.mockResolvedValue({
      success: true,
      entries: [{ id: 'file-1', name: 'blink-spark-backup-main-pubkey1.json' }],
      accessToken: 'token',
    });
    mockDownloadById.mockResolvedValue({
      success: true,
      content: buildEncryptedBackup('pubkey1', 'decrypted words'),
    });

    const { result } = await renderHook(() => useCloudRestore());
    await waitFor(() => {
      expect(result.current.isPassword).toBe(true);
    });

    await act(() => result.current.setPassword('secret'));
    await act(async () => {
      await result.current.handleDecrypt();
    });

    expect(mockRequestRestore).toHaveBeenCalledWith('decrypted words', 'cloud');
    expect(result.current.isPassword).toBe(false);
    expect(result.current.isPicker).toBe(true);
    expect(result.current.entries).toEqual([expect.objectContaining({ fileId: 'file-1' })]);
    expect(result.current.password).toBe('');
  });

  it('keeps the password form when the password is wrong', async () => {
    jest
      .requireMock('@app/utils/backup-payload')
      .parseEncryptedBackupPayload.mockImplementationOnce(() => {
        throw new BackupPayloadError(BackupPayloadErrorReason.WrongPassword, 'auth tag');
      });
    mockListBackups.mockResolvedValue({
      success: true,
      entries: [{ id: 'file-1', name: 'blink-spark-backup-main-pubkey1.json' }],
      accessToken: 'token',
    });
    mockDownloadById.mockResolvedValue({
      success: true,
      content: buildEncryptedBackup('pubkey1', 'decrypted words'),
    });

    const { result } = await renderHook(() => useCloudRestore());
    await waitFor(() => {
      expect(result.current.isPassword).toBe(true);
    });

    await act(async () => {
      await result.current.handleDecrypt();
    });

    expect(mockRequestRestore).not.toHaveBeenCalled();
    expect(result.current.isPassword).toBe(true);
    expect(result.current.passwordError).toBe('Wrong password');
  });

  it('keeps every backup on offer after a picked one is handed to the terms', async () => {
    mockListBackups.mockResolvedValue({
      success: true,
      entries: [
        { id: 'file-1', name: 'blink-spark-backup-main-pubkey1.json' },
        { id: 'file-2', name: 'blink-spark-backup-main-pubkey2.json' },
      ],
      accessToken: 'token',
    });
    mockDownloadById.mockImplementation((fileId: string) =>
      Promise.resolve({
        success: true,
        content: buildPlainBackup(fileId === 'file-1' ? 'pubkey1' : 'pubkey2', 'words'),
      }),
    );

    const { result } = await renderHook(() => useCloudRestore());
    await waitFor(() => {
      expect(result.current.isPicker).toBe(true);
    });

    await act(async () => {
      await result.current.handlePick(result.current.entries[1]);
    });

    expect(mockRequestRestore).toHaveBeenCalledWith('words', 'cloud');
    expect(result.current.isPicker).toBe(true);
    expect(result.current.entries.map((e) => e.fileId).sort()).toEqual(['file-1', 'file-2']);
  });
});
