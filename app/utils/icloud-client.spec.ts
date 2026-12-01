const mockSetProvider = jest.fn();
const mockSetProviderOptions = jest.fn();
const mockIsCloudAvailable = jest.fn();
const mockExists = jest.fn();
const mockReaddir = jest.fn();
const mockWriteFile = jest.fn();
const mockTriggerSync = jest.fn();
const mockReadFile = jest.fn();

jest.mock('react-native-cloud-storage', () => {
  class CloudStorageError extends Error {
    constructor(
      message: string,
      readonly code: string,
    ) {
      super(message);
    }
  }
  return {
    CloudStorageError,
    CloudStorageErrorCode: {
      FILE_NOT_FOUND: 'ERR_FILE_NOT_FOUND',
      DIRECTORY_NOT_FOUND: 'ERR_DIRECTORY_NOT_FOUND',
      AUTHENTICATION_FAILED: 'ERR_AUTHENTICATION_FAILED',
      ACCESS_TOKEN_MISSING: 'ERR_ACCESS_TOKEN_MISSING',
      NETWORK_ERROR: 'ERR_NETWORK_ERROR',
      READ_ERROR: 'ERR_READ_ERROR',
      WRITE_ERROR: 'ERR_WRITE_ERROR',
      FILE_NOT_DOWNLOADABLE: 'ERR_FILE_NOT_DOWNLOADABLE',
      UNKNOWN: 'ERR_UNKNOWN',
    },
    CloudStorageProvider: { ICloud: 'icloud', GoogleDrive: 'googledrive' },
    CloudStorageScope: { Documents: 'documents', AppData: 'app_data' },
    CloudStorage: {
      setProvider: (...args: unknown[]) => mockSetProvider(...args),
      setProviderOptions: (...args: unknown[]) => mockSetProviderOptions(...args),
      isCloudAvailable: () => mockIsCloudAvailable(),
      exists: (...args: unknown[]) => mockExists(...args),
      readdir: (...args: unknown[]) => mockReaddir(...args),
      writeFile: (...args: unknown[]) => mockWriteFile(...args),
      triggerSync: (...args: unknown[]) => mockTriggerSync(...args),
      readFile: (...args: unknown[]) => mockReadFile(...args),
    },
  };
});

import { CloudBackupErrorReason } from '@app/types/cloud-backup';
import {
  assertICloudAvailable,
  downloadAppDataFile,
  findAppDataFile,
  ICloudError,
  listAppDataFiles,
  uploadAppDataFile,
} from '@app/utils/icloud-client';
import { CloudStorageError, CloudStorageErrorCode } from 'react-native-cloud-storage';

const cloudError = (code: string, message = 'native failure') =>
  new (CloudStorageError as unknown as new (m: string, c: string) => Error)(message, code);

const captureError = async (promise: Promise<unknown>): Promise<ICloudError> => {
  try {
    await promise;
  } catch (err) {
    return err as ICloudError;
  }
  throw new Error('expected the promise to reject');
};

describe('icloud-client', () => {
  describe('provider configuration', () => {
    // Runs first: the module configures the provider once per module lifetime
    it('configures the iCloud provider with the AppData scope only once', async () => {
      mockIsCloudAvailable.mockResolvedValue(true);
      mockExists.mockResolvedValue(false);

      await assertICloudAvailable();
      await findAppDataFile('x');

      expect(mockSetProvider).toHaveBeenCalledTimes(1);
      expect(mockSetProvider).toHaveBeenCalledWith('icloud');
      expect(mockSetProviderOptions).toHaveBeenCalledTimes(1);
      expect(mockSetProviderOptions).toHaveBeenCalledWith({ scope: 'app_data' });
    });
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('ICloudError', () => {
    it('carries a reason, a message and its own name', () => {
      const err = new ICloudError(CloudBackupErrorReason.Auth, 'nope');
      expect(err).toBeInstanceOf(Error);
      expect(err.reason).toBe('auth');
      expect(err.message).toBe('nope');
      expect(err.name).toBe('ICloudError');
    });
  });

  describe('assertICloudAvailable', () => {
    it('resolves when iCloud is available', async () => {
      mockIsCloudAvailable.mockResolvedValue(true);
      await expect(assertICloudAvailable()).resolves.toBeUndefined();
      expect(mockSetProvider).not.toHaveBeenCalled();
    });

    it('throws an auth error asking the user to sign in when iCloud is unavailable', async () => {
      mockIsCloudAvailable.mockResolvedValue(false);
      const err = await captureError(assertICloudAvailable());
      expect(err).toBeInstanceOf(ICloudError);
      expect(err.reason).toBe(CloudBackupErrorReason.Auth);
      expect(err.message).toBe(
        'iCloud Drive is not available. Sign in to iCloud and enable iCloud Drive for this app in Settings.',
      );
    });

    it('wraps a failing availability check', async () => {
      mockIsCloudAvailable.mockRejectedValue(new Error('bridge down'));
      const err = await captureError(assertICloudAvailable());
      expect(err.reason).toBe(CloudBackupErrorReason.Unknown);
      expect(err.message).toBe('iCloud availability check failed: bridge down');
    });
  });

  describe('findAppDataFile', () => {
    it('returns the file name when the file exists in the AppData scope', async () => {
      mockExists.mockResolvedValue(true);
      await expect(findAppDataFile('backup.json')).resolves.toBe('backup.json');
      expect(mockExists).toHaveBeenCalledWith('backup.json', 'app_data');
    });

    it('returns undefined when the file does not exist', async () => {
      mockExists.mockResolvedValue(false);
      await expect(findAppDataFile('backup.json')).resolves.toBeUndefined();
    });

    it('passes an ICloudError through unchanged', async () => {
      const original = new ICloudError(CloudBackupErrorReason.Cancelled, 'cancelled');
      mockExists.mockRejectedValue(original);
      await expect(findAppDataFile('backup.json')).rejects.toBe(original);
    });

    it('wraps a non-Error rejection using its string form', async () => {
      mockExists.mockRejectedValue('weird');
      const err = await captureError(findAppDataFile('backup.json'));
      expect(err.reason).toBe(CloudBackupErrorReason.Unknown);
      expect(err.message).toBe('iCloud query failed: weird');
    });
  });

  describe('listAppDataFiles', () => {
    it('lists root AppData files that start with the prefix, using the name as id', async () => {
      mockReaddir.mockResolvedValue(['blink-a.json', 'other.json', 'blink-b.json']);
      await expect(listAppDataFiles('blink-')).resolves.toEqual([
        { id: 'blink-a.json', name: 'blink-a.json' },
        { id: 'blink-b.json', name: 'blink-b.json' },
      ]);
      expect(mockReaddir).toHaveBeenCalledWith('/', 'app_data');
    });

    it('wraps a listing failure', async () => {
      mockReaddir.mockRejectedValue(cloudError(CloudStorageErrorCode.NETWORK_ERROR, 'offline'));
      const err = await captureError(listAppDataFiles('blink-'));
      expect(err.reason).toBe(CloudBackupErrorReason.Transient);
      expect(err.message).toBe('iCloud list failed (ERR_NETWORK_ERROR): offline');
    });
  });

  describe('uploadAppDataFile', () => {
    it('writes the content to the AppData scope', async () => {
      mockWriteFile.mockResolvedValue(undefined);
      await uploadAppDataFile({ content: '{}', fileName: 'backup.json' });
      expect(mockWriteFile).toHaveBeenCalledWith('backup.json', '{}', 'app_data');
    });

    it('wraps a write failure', async () => {
      mockWriteFile.mockRejectedValue(cloudError(CloudStorageErrorCode.WRITE_ERROR, 'disk'));
      const err = await captureError(uploadAppDataFile({ content: '{}', fileName: 'backup.json' }));
      expect(err.reason).toBe(CloudBackupErrorReason.Transient);
      expect(err.message).toBe('iCloud upload failed (ERR_WRITE_ERROR): disk');
    });
  });

  describe('downloadAppDataFile', () => {
    it('syncs the file first and returns its content', async () => {
      mockTriggerSync.mockResolvedValue(undefined);
      mockReadFile.mockResolvedValue('content');
      await expect(downloadAppDataFile('backup.json')).resolves.toBe('content');
      expect(mockTriggerSync).toHaveBeenCalledWith('backup.json', 'app_data');
      expect(mockReadFile).toHaveBeenCalledWith('backup.json', 'app_data');
    });

    it('ignores a failing sync and still reads the file', async () => {
      mockTriggerSync.mockRejectedValue(new Error('sync failed'));
      mockReadFile.mockResolvedValue('cached');
      await expect(downloadAppDataFile('backup.json')).resolves.toBe('cached');
    });

    it('wraps a read failure', async () => {
      mockTriggerSync.mockResolvedValue(undefined);
      mockReadFile.mockRejectedValue(cloudError(CloudStorageErrorCode.FILE_NOT_FOUND, 'gone'));
      const err = await captureError(downloadAppDataFile('backup.json'));
      expect(err.reason).toBe(CloudBackupErrorReason.NotFound);
      expect(err.message).toBe('iCloud download failed (ERR_FILE_NOT_FOUND): gone');
    });
  });

  describe('error classification', () => {
    it.each([
      ['ERR_FILE_NOT_FOUND', CloudBackupErrorReason.NotFound],
      ['ERR_DIRECTORY_NOT_FOUND', CloudBackupErrorReason.NotFound],
      ['ERR_AUTHENTICATION_FAILED', CloudBackupErrorReason.Auth],
      ['ERR_ACCESS_TOKEN_MISSING', CloudBackupErrorReason.Auth],
      ['ERR_NETWORK_ERROR', CloudBackupErrorReason.Transient],
      ['ERR_READ_ERROR', CloudBackupErrorReason.Transient],
      ['ERR_WRITE_ERROR', CloudBackupErrorReason.Transient],
      ['ERR_FILE_NOT_DOWNLOADABLE', CloudBackupErrorReason.Transient],
      ['ERR_UNKNOWN', CloudBackupErrorReason.Unknown],
    ])('classifies %s as %s', async (code, reason) => {
      mockExists.mockRejectedValue(cloudError(code));
      const err = await captureError(findAppDataFile('backup.json'));
      expect(err).toBeInstanceOf(ICloudError);
      expect(err.reason).toBe(reason);
    });
  });
});
