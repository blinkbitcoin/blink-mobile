import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { useICloudBackup } from '@app/screens/self-custodial/onboarding/hooks/use-icloud-backup';
import { CloudBackupErrorReason } from '@app/types/cloud-backup';
import { act, renderHook } from '@testing-library/react-native';

loadLocale('en');
const LL = i18nObject('en');

const mockAssertICloudAvailable = jest.fn();
const mockFindAppDataFile = jest.fn();
const mockUploadAppDataFile = jest.fn();
const mockDownloadAppDataFile = jest.fn();
const mockListAppDataFiles = jest.fn();

jest.mock('@app/utils/icloud-client', () => {
  const actual = jest.requireActual('@app/utils/icloud-client');
  return {
    ...actual,
    assertICloudAvailable: () => mockAssertICloudAvailable(),
    findAppDataFile: (...args: readonly unknown[]) => mockFindAppDataFile(...args),
    uploadAppDataFile: (...args: readonly unknown[]) => mockUploadAppDataFile(...args),
    downloadAppDataFile: (...args: readonly unknown[]) => mockDownloadAppDataFile(...args),
    listAppDataFiles: (...args: readonly unknown[]) => mockListAppDataFiles(...args),
  };
});

const mockRecordError = jest.fn();
const mockCrashlyticsLog = jest.fn();
jest.mock('@react-native-firebase/crashlytics', () =>
  jest.requireActual('@mocks/firebase-modular').fromNamespaced('getCrashlytics', () => ({
    recordError: (...args: readonly unknown[]) => mockRecordError(...args),
    log: (...args: readonly unknown[]) => mockCrashlyticsLog(...args),
  })),
);

const { ICloudError } = jest.requireActual(
  '@app/utils/icloud-client',
) as typeof import('@app/utils/icloud-client');

describe('useICloudBackup', () => {
  describe('resolveErrorMessage', () => {
    const resolve = async (reason: CloudBackupErrorReason) => {
      const { result } = await renderHook(() => useICloudBackup());
      return result.current.resolveErrorMessage(reason, LL);
    };

    const genericMessage = LL.BackupScreen.CloudBackup.signInFailed({
      provider: LL.BackupScreen.BackupMethod.appleICloud(),
    });

    /** iOS has no storageAccessRequired analogue, so a withheld permission intentionally lands
     *  on the generic sign-in message rather than a Drive-specific one. */
    it('falls back to the generic sign-in message for a permission-denied reason', async () => {
      expect(await resolve(CloudBackupErrorReason.PermissionDenied)).toBe(genericMessage);
    });

    /** Cancellation is the user's own action; the generic message is the intended catch-all. */
    it('falls back to the generic sign-in message for a cancelled reason', async () => {
      expect(await resolve(CloudBackupErrorReason.Cancelled)).toBe(genericMessage);
    });

    it('tells the user iCloud is not available for an auth reason', async () => {
      expect(await resolve(CloudBackupErrorReason.Auth)).toBe(
        LL.BackupScreen.CloudBackup.cloudNotAvailable(),
      );
    });

    it('shows the network error for a transient reason', async () => {
      expect(await resolve(CloudBackupErrorReason.Transient)).toBe(
        LL.BackupScreen.CloudBackup.networkError(),
      );
    });
  });

  describe('successful operations', () => {
    const session = { accessToken: 'icloud', existingFileId: undefined };

    beforeEach(() => {
      jest.clearAllMocks();
    });

    it('starts a session with the synthetic token and the existing file id', async () => {
      mockAssertICloudAvailable.mockResolvedValueOnce(undefined);
      mockFindAppDataFile.mockResolvedValueOnce('backup.json');

      const { result } = await renderHook(() => useICloudBackup());

      let sessionResult: Awaited<ReturnType<typeof result.current.startSession>> | undefined;
      await act(async () => {
        sessionResult = await result.current.startSession('backup.json');
      });

      expect(mockFindAppDataFile).toHaveBeenCalledWith('backup.json');
      expect(sessionResult).toEqual({
        success: true,
        session: { accessToken: 'icloud', existingFileId: 'backup.json' },
      });
    });

    it('uploads the content under the file name and clears loading afterwards', async () => {
      let resolveUpload: () => void = () => undefined;
      mockUploadAppDataFile.mockReturnValueOnce(
        new Promise<void>((resolve) => {
          resolveUpload = resolve;
        }),
      );

      const { result } = await renderHook(() => useICloudBackup());
      expect(result.current.loading).toBe(false);

      let pending: ReturnType<typeof result.current.upload> | undefined;
      await act(() => {
        pending = result.current.upload('{"a":1}', 'backup.json', session);
      });
      expect(result.current.loading).toBe(true);

      let uploadResult: Awaited<ReturnType<typeof result.current.upload>> | undefined;
      await act(async () => {
        resolveUpload();
        uploadResult = await pending;
      });

      expect(mockUploadAppDataFile).toHaveBeenCalledWith({
        content: '{"a":1}',
        fileName: 'backup.json',
      });
      expect(uploadResult).toEqual({ success: true });
      expect(result.current.loading).toBe(false);
    });

    it('downloads a file by id and returns its content', async () => {
      mockDownloadAppDataFile.mockResolvedValueOnce('encrypted-content');

      const { result } = await renderHook(() => useICloudBackup());

      let downloadResult: Awaited<ReturnType<typeof result.current.downloadById>> | undefined;
      await act(async () => {
        downloadResult = await result.current.downloadById('file-1', 'icloud');
      });

      expect(mockDownloadAppDataFile).toHaveBeenCalledWith('file-1');
      expect(downloadResult).toEqual({ success: true, content: 'encrypted-content' });
      expect(result.current.loading).toBe(false);
    });

    it('lists backups by prefix with the synthetic token', async () => {
      const entries = [{ id: 'b1', name: 'blink-backup-1.json' }];
      mockAssertICloudAvailable.mockResolvedValueOnce(undefined);
      mockListAppDataFiles.mockResolvedValueOnce(entries);

      const { result } = await renderHook(() => useICloudBackup());

      let listResult: Awaited<ReturnType<typeof result.current.listBackups>> | undefined;
      await act(async () => {
        listResult = await result.current.listBackups('blink-backup');
      });

      expect(mockListAppDataFiles).toHaveBeenCalledWith('blink-backup');
      expect(listResult).toEqual({ success: true, entries, accessToken: 'icloud' });
    });
  });

  describe('error reporting', () => {
    const session = { accessToken: 'icloud', existingFileId: undefined };

    beforeEach(() => {
      jest.clearAllMocks();
    });

    it('does not record when the device is not signed into iCloud (Auth = user state)', async () => {
      mockAssertICloudAvailable.mockRejectedValueOnce(
        new ICloudError(CloudBackupErrorReason.Auth, 'iCloud is not available'),
      );

      const { result } = await renderHook(() => useICloudBackup());

      let sessionResult: Awaited<ReturnType<typeof result.current.startSession>> | undefined;
      await act(async () => {
        sessionResult = await result.current.startSession('backup.json');
      });

      expect(sessionResult).toEqual({
        success: false,
        reason: CloudBackupErrorReason.Auth,
      });
      expect(mockRecordError).not.toHaveBeenCalled();
      expect(mockCrashlyticsLog).toHaveBeenCalledWith(expect.stringContaining('[expected]'));
    });

    it('downgrades transient iCloud errors to a breadcrumb', async () => {
      mockUploadAppDataFile.mockRejectedValueOnce(
        new ICloudError(CloudBackupErrorReason.Transient, 'iCloud request rate limited'),
      );

      const { result } = await renderHook(() => useICloudBackup());

      let uploadResult: Awaited<ReturnType<typeof result.current.upload>> | undefined;
      await act(async () => {
        uploadResult = await result.current.upload('{}', 'backup.json', session);
      });

      expect(uploadResult).toEqual({
        success: false,
        reason: CloudBackupErrorReason.Transient,
      });
      expect(mockRecordError).not.toHaveBeenCalled();
    });

    it('records unknown ICloudErrors as defects, preserving the instance', async () => {
      const original = new ICloudError(
        CloudBackupErrorReason.Unknown,
        'iCloud query failed: malformed response',
      );
      mockUploadAppDataFile.mockRejectedValueOnce(original);

      const { result } = await renderHook(() => useICloudBackup());

      await act(async () => {
        await result.current.upload('{}', 'backup.json', session);
      });

      expect(mockRecordError).toHaveBeenCalledWith(original);
    });

    it('wraps non-ICloudError failures with operation context', async () => {
      mockDownloadAppDataFile.mockRejectedValueOnce(new Error('plain JS error'));

      const { result } = await renderHook(() => useICloudBackup());

      await act(async () => {
        await result.current.downloadById('file-1', 'icloud');
      });

      expect(mockRecordError).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'iCloud download failed: plain JS error' }),
      );
    });

    it('reports a failed download of a plain error with an unknown reason', async () => {
      mockDownloadAppDataFile.mockRejectedValueOnce(new Error('plain JS error'));

      const { result } = await renderHook(() => useICloudBackup());

      let downloadResult: Awaited<ReturnType<typeof result.current.downloadById>> | undefined;
      await act(async () => {
        downloadResult = await result.current.downloadById('file-1', 'icloud');
      });

      expect(downloadResult).toEqual({
        success: false,
        reason: CloudBackupErrorReason.Unknown,
      });
      expect(result.current.loading).toBe(false);
    });

    it('stringifies non-Error throws when listing fails', async () => {
      mockAssertICloudAvailable.mockResolvedValueOnce(undefined);
      mockListAppDataFiles.mockRejectedValueOnce('query exploded');

      const { result } = await renderHook(() => useICloudBackup());

      let listResult: Awaited<ReturnType<typeof result.current.listBackups>> | undefined;
      await act(async () => {
        listResult = await result.current.listBackups('blink-backup');
      });

      expect(listResult).toEqual({
        success: false,
        reason: CloudBackupErrorReason.Unknown,
      });
      expect(mockRecordError).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'iCloud list failed: query exploded' }),
      );
    });

    it('reports an unavailable iCloud when listing as an expected auth state', async () => {
      mockAssertICloudAvailable.mockRejectedValueOnce(
        new ICloudError(CloudBackupErrorReason.Auth, 'iCloud is not available'),
      );

      const { result } = await renderHook(() => useICloudBackup());

      let listResult: Awaited<ReturnType<typeof result.current.listBackups>> | undefined;
      await act(async () => {
        listResult = await result.current.listBackups('blink-backup');
      });

      expect(listResult).toEqual({ success: false, reason: CloudBackupErrorReason.Auth });
      expect(mockListAppDataFiles).not.toHaveBeenCalled();
      expect(mockRecordError).not.toHaveBeenCalled();
    });
  });
});
