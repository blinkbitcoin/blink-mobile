import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { useGoogleDriveBackup } from '@app/screens/self-custodial/onboarding/hooks/use-google-drive-backup';
import type { CloudBackupErrorReason } from '@app/types/cloud-backup';
import { act, renderHook } from '@testing-library/react-native';
import { Platform } from 'react-native';

loadLocale('en');
const LL = i18nObject('en');

const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';

/** Mirrors the shape the library returns, which is what the scope check reads. */
const signInSuccess = (scopes: readonly string[] = [DRIVE_SCOPE]) => ({
  type: 'success' as const,
  data: { scopes },
});

const mockConfigure = jest.fn();
const mockHasPlayServices = jest.fn(() => Promise.resolve(true));
const mockSignOut = jest.fn(() => Promise.resolve());
const mockSignIn = jest.fn((): Promise<unknown> => Promise.resolve(signInSuccess()));
const mockAddScopes = jest.fn(
  (..._args: readonly unknown[]): Promise<unknown> => Promise.resolve(signInSuccess()),
);
const mockGetTokens = jest.fn(() =>
  Promise.resolve({ accessToken: 'test-access-token', idToken: 'token' }),
);
const mockClearCachedAccessToken = jest.fn(
  (..._args: readonly unknown[]): Promise<null> => Promise.resolve(null),
);

jest.mock('@react-native-google-signin/google-signin', () => ({
  GoogleSignin: {
    configure: (...args: readonly unknown[]) => mockConfigure(...args),
    hasPlayServices: () => mockHasPlayServices(),
    signOut: () => mockSignOut(),
    signIn: () => mockSignIn(),
    addScopes: (...args: readonly unknown[]) => mockAddScopes(...args),
    getTokens: () => mockGetTokens(),
    clearCachedAccessToken: (...args: readonly unknown[]) => mockClearCachedAccessToken(...args),
  },
  statusCodes: {
    SIGN_IN_CANCELLED: 'SIGN_IN_CANCELLED',
    IN_PROGRESS: 'IN_PROGRESS',
    PLAY_SERVICES_NOT_AVAILABLE: 'PLAY_SERVICES_NOT_AVAILABLE',
    SIGN_IN_REQUIRED: 'SIGN_IN_REQUIRED',
  },
}));

const mockFindAppDataFile = jest.fn();
const mockUploadAppDataFile = jest.fn();
const mockDownloadAppDataFile = jest.fn();
const mockListAppDataFiles = jest.fn();
const mockDeleteAppDataFile = jest.fn();

jest.mock('@app/utils/google-drive-client', () => {
  const actual = jest.requireActual('@app/utils/google-drive-client');
  return {
    ...actual,
    findAppDataFile: (...args: readonly unknown[]) => mockFindAppDataFile(...args),
    uploadAppDataFile: (...args: readonly unknown[]) => mockUploadAppDataFile(...args),
    downloadAppDataFile: (...args: readonly unknown[]) => mockDownloadAppDataFile(...args),
    listAppDataFiles: (...args: readonly unknown[]) => mockListAppDataFiles(...args),
    deleteAppDataFile: (...args: readonly unknown[]) => mockDeleteAppDataFile(...args),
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

const { DriveError } = jest.requireActual(
  '@app/utils/google-drive-client',
) as typeof import('@app/utils/google-drive-client');
const { CloudBackupErrorReason: DriveErrorReason } = jest.requireActual(
  '@app/types/cloud-backup',
) as typeof import('@app/types/cloud-backup');

// eslint-disable-next-line max-lines-per-function
describe('useGoogleDriveBackup', () => {
  /** clearAllMocks leaves queued *Once values behind, so an unconsumed one would be served
   *  to the next test. Reset drains them, which means re-declaring every default here. */
  beforeEach(() => {
    jest.resetAllMocks();
    mockHasPlayServices.mockResolvedValue(true);
    mockSignOut.mockResolvedValue(undefined);
    mockSignIn.mockResolvedValue(signInSuccess());
    mockAddScopes.mockResolvedValue(signInSuccess());
    mockGetTokens.mockResolvedValue({
      accessToken: 'test-access-token',
      idToken: 'token',
    });
    mockClearCachedAccessToken.mockResolvedValue(null);
  });

  it('returns initial state', async () => {
    const { result } = await renderHook(() => useGoogleDriveBackup());
    expect(result.current.loading).toBe(false);
  });

  describe('startSession', () => {
    it('signs in and checks for existing file', async () => {
      mockFindAppDataFile.mockResolvedValueOnce(undefined);

      const { result } = await renderHook(() => useGoogleDriveBackup());

      let sessionResult: Awaited<ReturnType<typeof result.current.startSession>> | undefined;
      await act(async () => {
        sessionResult = await result.current.startSession('backup.json');
      });

      expect(mockConfigure).toHaveBeenCalled();
      expect(mockSignIn).toHaveBeenCalled();
      expect(sessionResult).toEqual({
        success: true,
        session: { accessToken: 'test-access-token', existingFileId: undefined },
      });
    });

    it('returns existing file id when backup exists', async () => {
      mockFindAppDataFile.mockResolvedValueOnce('existing-id');

      const { result } = await renderHook(() => useGoogleDriveBackup());

      let sessionResult: Awaited<ReturnType<typeof result.current.startSession>> | undefined;
      await act(async () => {
        sessionResult = await result.current.startSession('backup.json');
      });

      expect(sessionResult).toMatchObject({
        success: true,
        session: { existingFileId: 'existing-id' },
      });
    });

    it('returns failure result on sign-in failure', async () => {
      mockSignIn.mockRejectedValueOnce(new Error('Sign in cancelled'));

      const { result } = await renderHook(() => useGoogleDriveBackup());

      let sessionResult: Awaited<ReturnType<typeof result.current.startSession>> | undefined;
      await act(async () => {
        sessionResult = await result.current.startSession('backup.json');
      });

      expect(sessionResult).toEqual({
        success: false,
        reason: DriveErrorReason.Unknown,
      });
      expect(mockRecordError).toHaveBeenCalledTimes(1);
    });

    it('does not record sign-in cancellations signalled by google-signin status codes', async () => {
      mockSignIn.mockRejectedValueOnce(
        Object.assign(new Error('user cancelled the sign in flow'), {
          code: 'SIGN_IN_CANCELLED',
        }),
      );

      const { result } = await renderHook(() => useGoogleDriveBackup());

      let sessionResult: Awaited<ReturnType<typeof result.current.startSession>> | undefined;
      await act(async () => {
        sessionResult = await result.current.startSession('backup.json');
      });

      expect(sessionResult).toEqual({
        success: false,
        reason: DriveErrorReason.Unknown,
      });
      expect(mockRecordError).not.toHaveBeenCalled();
      expect(mockCrashlyticsLog).toHaveBeenCalledWith(expect.stringContaining('[expected]'));
    });

    it('checks play services before signing in on android', async () => {
      const originalOS = Platform.OS;
      Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
      mockFindAppDataFile.mockResolvedValueOnce(undefined);

      try {
        const { result } = await renderHook(() => useGoogleDriveBackup());
        await act(async () => {
          await result.current.startSession('backup.json');
        });
      } finally {
        Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
      }

      expect(mockHasPlayServices).toHaveBeenCalled();
    });

    /** Signing out first only clears a stale session; there may be none to clear. */
    it('signs in anyway when the preceding sign-out fails', async () => {
      mockSignOut.mockRejectedValueOnce(new Error('no session to clear'));
      mockFindAppDataFile.mockResolvedValueOnce(undefined);

      const { result } = await renderHook(() => useGoogleDriveBackup());
      let sessionResult: Awaited<ReturnType<typeof result.current.startSession>> | undefined;
      await act(async () => {
        sessionResult = await result.current.startSession('backup.json');
      });

      expect(sessionResult).toMatchObject({ success: true });
    });
  });

  /** Google's granular consent lets the user finish sign-in with the Drive scope
   *  unchecked, which used to surface as a generic "sign in failed". */
  describe('drive scope consent', () => {
    const startSession = async () => {
      const { result } = await renderHook(() => useGoogleDriveBackup());
      let sessionResult: Awaited<ReturnType<typeof result.current.startSession>> | undefined;
      await act(async () => {
        sessionResult = await result.current.startSession('backup.json');
      });
      return sessionResult;
    };

    it('does not re-prompt when the scope was granted', async () => {
      mockFindAppDataFile.mockResolvedValueOnce(undefined);

      const sessionResult = await startSession();

      expect(mockAddScopes).not.toHaveBeenCalled();
      expect(sessionResult).toMatchObject({ success: true });
    });

    it('re-prompts for the scope when it was declined, and continues once granted', async () => {
      mockSignIn.mockResolvedValueOnce(signInSuccess(['openid', 'email']));
      mockAddScopes.mockResolvedValueOnce(signInSuccess());
      mockFindAppDataFile.mockResolvedValueOnce(undefined);

      const sessionResult = await startSession();

      expect(mockAddScopes).toHaveBeenCalledWith({ scopes: [DRIVE_SCOPE] });
      expect(sessionResult).toMatchObject({ success: true });
    });

    it('fails with permission-denied when the scope is declined twice', async () => {
      mockSignIn.mockResolvedValueOnce(signInSuccess(['openid', 'email']));
      mockAddScopes.mockResolvedValueOnce(signInSuccess(['openid', 'email']));

      const sessionResult = await startSession();

      expect(sessionResult).toEqual({
        success: false,
        reason: DriveErrorReason.PermissionDenied,
      });
    });

    it('fails with permission-denied when the re-prompt is dismissed', async () => {
      mockSignIn.mockResolvedValueOnce(signInSuccess(['openid', 'email']));
      mockAddScopes.mockResolvedValueOnce(null);

      const sessionResult = await startSession();

      expect(sessionResult).toEqual({
        success: false,
        reason: DriveErrorReason.PermissionDenied,
      });
    });

    it('fails with permission-denied when the re-prompt is cancelled', async () => {
      mockSignIn.mockResolvedValueOnce(signInSuccess(['openid', 'email']));
      mockAddScopes.mockResolvedValueOnce({ type: 'cancelled', data: null });

      const sessionResult = await startSession();

      expect(sessionResult).toEqual({
        success: false,
        reason: DriveErrorReason.PermissionDenied,
      });
    });

    /** A declined scope is the user's choice, so it must not reach the crash reports. */
    it('does not report a declined scope to crashlytics', async () => {
      mockSignIn.mockResolvedValueOnce(signInSuccess(['openid', 'email']));
      mockAddScopes.mockResolvedValueOnce(null);

      await startSession();

      expect(mockRecordError).not.toHaveBeenCalled();
    });

    it('treats a re-prompt that does not confirm the scope as a refusal', async () => {
      mockSignIn.mockResolvedValueOnce(signInSuccess(['openid', 'email']));
      mockAddScopes.mockResolvedValueOnce({ type: 'success', data: {} });

      const sessionResult = await startSession();

      expect(sessionResult).toEqual({
        success: false,
        reason: DriveErrorReason.PermissionDenied,
      });
    });

    /** The proactive check cannot see a scope list the SDK never sent, so Drive answers
     *  403 instead; it must still reach the user as a permission problem, not a crash. */
    it('maps a scope-insufficient 403 from Drive to permission-denied', async () => {
      mockFindAppDataFile.mockRejectedValueOnce(
        new DriveError(
          DriveErrorReason.PermissionDenied,
          'Drive query failed (403): {"reason":"ACCESS_TOKEN_SCOPE_INSUFFICIENT"}',
          403,
        ),
      );

      const sessionResult = await startSession();

      expect(sessionResult).toEqual({
        success: false,
        reason: DriveErrorReason.PermissionDenied,
      });
      expect(mockRecordError).not.toHaveBeenCalled();
    });

    /** Defensive: a successful response with no scope list must not trap the user in a
     *  re-prompt loop. */
    it('skips the check when the response carries no scope list', async () => {
      mockSignIn.mockResolvedValueOnce({ type: 'success', data: {} });
      mockFindAppDataFile.mockResolvedValueOnce(undefined);

      const sessionResult = await startSession();

      expect(mockAddScopes).not.toHaveBeenCalled();
      expect(sessionResult).toMatchObject({ success: true });
    });
  });

  /** A dismissed sign-in sheet is the user backing out, not a failure: it must stop before
   *  getTokens() and stay out of the crash reports. */
  describe('cancelled sign-in', () => {
    const startSession = async () => {
      const { result } = await renderHook(() => useGoogleDriveBackup());
      let sessionResult: Awaited<ReturnType<typeof result.current.startSession>> | undefined;
      await act(async () => {
        sessionResult = await result.current.startSession('backup.json');
      });
      return sessionResult;
    };

    it('returns cancelled and never reaches getTokens when the sheet is dismissed', async () => {
      mockSignIn.mockResolvedValueOnce({ type: 'cancelled', data: null });

      const sessionResult = await startSession();

      expect(sessionResult).toEqual({
        success: false,
        reason: DriveErrorReason.Cancelled,
      });
      expect(mockAddScopes).not.toHaveBeenCalled();
      expect(mockGetTokens).not.toHaveBeenCalled();
    });

    it('does not report a cancelled sign-in to crashlytics', async () => {
      mockSignIn.mockResolvedValueOnce({ type: 'cancelled', data: null });

      await startSession();

      expect(mockRecordError).not.toHaveBeenCalled();
    });
  });

  /** Revoking access server-side leaves the dead token in the sign-in cache, so Drive kept
   *  answering 401 with a token the SDK still handed back as valid. */
  describe('stale access token', () => {
    const unauthorized = () =>
      new DriveError(DriveErrorReason.Auth, 'Drive query failed (401)', 401);

    it('clears the cached token and retries once with a fresh one', async () => {
      mockFindAppDataFile
        .mockRejectedValueOnce(unauthorized())
        .mockResolvedValueOnce('existing-id');
      mockGetTokens
        .mockResolvedValueOnce({ accessToken: 'test-access-token', idToken: 'token' })
        .mockResolvedValueOnce({ accessToken: 'refreshed-token', idToken: 'token' });

      const { result } = await renderHook(() => useGoogleDriveBackup());
      let sessionResult: Awaited<ReturnType<typeof result.current.startSession>> | undefined;
      await act(async () => {
        sessionResult = await result.current.startSession('backup.json');
      });

      expect(mockClearCachedAccessToken).toHaveBeenCalledWith('test-access-token');
      expect(sessionResult).toEqual({
        success: true,
        session: { accessToken: 'refreshed-token', existingFileId: 'existing-id' },
      });
    });

    it('hands the refreshed token to the session', async () => {
      mockListAppDataFiles.mockRejectedValueOnce(unauthorized()).mockResolvedValueOnce([]);
      mockGetTokens
        .mockResolvedValueOnce({ accessToken: 'test-access-token', idToken: 'token' })
        .mockResolvedValueOnce({ accessToken: 'refreshed-token', idToken: 'token' });

      const { result } = await renderHook(() => useGoogleDriveBackup());
      let listResult: Awaited<ReturnType<typeof result.current.listBackups>> | undefined;
      await act(async () => {
        listResult = await result.current.listBackups('prefix-');
      });

      expect(listResult).toMatchObject({ success: true, accessToken: 'refreshed-token' });
    });

    it('gives up when the refreshed token is rejected too', async () => {
      mockFindAppDataFile
        .mockRejectedValueOnce(unauthorized())
        .mockRejectedValueOnce(unauthorized());

      const { result } = await renderHook(() => useGoogleDriveBackup());
      let sessionResult: Awaited<ReturnType<typeof result.current.startSession>> | undefined;
      await act(async () => {
        sessionResult = await result.current.startSession('backup.json');
      });

      expect(mockClearCachedAccessToken).toHaveBeenCalledTimes(1);
      expect(sessionResult).toEqual({ success: false, reason: DriveErrorReason.Auth });
    });

    /** A 403 is a withheld permission: a new token cannot fix it, so retrying is wasted. */
    it('does not retry a 403', async () => {
      mockFindAppDataFile.mockRejectedValueOnce(
        new DriveError(DriveErrorReason.Auth, 'Drive query failed (403)', 403),
      );

      const { result } = await renderHook(() => useGoogleDriveBackup());
      await act(async () => {
        await result.current.startSession('backup.json');
      });

      expect(mockClearCachedAccessToken).not.toHaveBeenCalled();
      expect(mockFindAppDataFile).toHaveBeenCalledTimes(1);
    });

    /** Losing the 401 to the refresh machinery's own error would hide the diagnosis. */
    it('keeps the original 401 when the token refresh itself fails', async () => {
      mockFindAppDataFile.mockRejectedValueOnce(unauthorized());
      mockClearCachedAccessToken.mockRejectedValueOnce(new Error('sign-in required'));

      const { result } = await renderHook(() => useGoogleDriveBackup());
      let sessionResult: Awaited<ReturnType<typeof result.current.startSession>> | undefined;
      await act(async () => {
        sessionResult = await result.current.startSession('backup.json');
      });

      expect(sessionResult).toEqual({ success: false, reason: DriveErrorReason.Auth });
      expect(mockFindAppDataFile).toHaveBeenCalledTimes(1);
    });

    it('retries an upload with a fresh token', async () => {
      mockUploadAppDataFile.mockRejectedValueOnce(unauthorized()).mockResolvedValueOnce(undefined);
      mockGetTokens.mockResolvedValueOnce({
        accessToken: 'refreshed-token',
        idToken: 'token',
      });

      const { result } = await renderHook(() => useGoogleDriveBackup());
      let uploadResult: Awaited<ReturnType<typeof result.current.upload>> | undefined;
      await act(async () => {
        uploadResult = await result.current.upload('{"test": true}', 'backup.json', {
          accessToken: 'test-token',
          existingFileId: undefined,
        });
      });

      expect(uploadResult).toEqual({ success: true, accessToken: 'refreshed-token' });
      expect(mockUploadAppDataFile).toHaveBeenLastCalledWith(
        expect.objectContaining({ accessToken: 'refreshed-token' }),
      );
    });

    it('retries a download with a fresh token', async () => {
      mockDownloadAppDataFile
        .mockRejectedValueOnce(unauthorized())
        .mockResolvedValueOnce('{"mnemonic":"words"}');
      mockGetTokens.mockResolvedValueOnce({
        accessToken: 'refreshed-token',
        idToken: 'token',
      });

      const { result } = await renderHook(() => useGoogleDriveBackup());
      let downloadResult: Awaited<ReturnType<typeof result.current.downloadById>> | undefined;
      await act(async () => {
        downloadResult = await result.current.downloadById('file-1', 'token-abc');
      });

      expect(downloadResult).toEqual({
        success: true,
        content: '{"mnemonic":"words"}',
        accessToken: 'refreshed-token',
      });
      expect(mockDownloadAppDataFile).toHaveBeenLastCalledWith('file-1', 'refreshed-token');
    });
  });

  describe('upload', () => {
    const mockSession = { accessToken: 'test-token', existingFileId: undefined };

    it('creates new file with POST', async () => {
      mockUploadAppDataFile.mockResolvedValueOnce(undefined);

      const { result } = await renderHook(() => useGoogleDriveBackup());

      let uploadResult = { success: false } as { success: boolean };
      await act(async () => {
        uploadResult = await result.current.upload('{"test": true}', 'backup.json', mockSession);
      });

      expect(uploadResult.success).toBe(true);
      expect(mockUploadAppDataFile).toHaveBeenCalledWith(
        expect.objectContaining({
          content: '{"test": true}',
          fileName: 'backup.json',
          accessToken: 'test-token',
        }),
      );
      expect(mockDeleteAppDataFile).not.toHaveBeenCalled();
    });

    describe("replacing this wallet's backup", () => {
      const sessionWithFile = { accessToken: 'test-token', existingFileId: 'file-123' };

      const runUpload = async () => {
        const { result } = await renderHook(() => useGoogleDriveBackup());
        let uploadResult: Awaited<ReturnType<typeof result.current.upload>> | undefined;
        await act(async () => {
          uploadResult = await result.current.upload(
            '{"test": true}',
            'backup.json',
            sessionWithFile,
          );
        });
        return uploadResult;
      };

      it('writes a new file, then deletes the old one', async () => {
        const calls: string[] = [];
        mockUploadAppDataFile.mockImplementationOnce(async () => {
          calls.push('upload');
        });
        mockDeleteAppDataFile.mockImplementationOnce(async () => {
          calls.push('delete');
        });

        const uploadResult = await runUpload();

        expect(uploadResult).toEqual({ success: true, accessToken: 'test-token' });
        expect(calls).toEqual(['upload', 'delete']);
        expect(mockUploadAppDataFile).toHaveBeenCalledWith(
          expect.not.objectContaining({ existingId: expect.anything() }),
        );
        expect(mockDeleteAppDataFile).toHaveBeenCalledWith('file-123', 'test-token');
      });

      it('keeps the old file when the new one fails to upload', async () => {
        mockUploadAppDataFile.mockRejectedValueOnce(
          new DriveError(DriveErrorReason.Transient, 'Drive network error'),
        );

        const uploadResult = await runUpload();

        expect(uploadResult).toEqual({
          success: false,
          reason: DriveErrorReason.Transient,
        });
        expect(mockDeleteAppDataFile).not.toHaveBeenCalled();
      });

      it("still succeeds, and reports, when the old file can't be deleted", async () => {
        mockUploadAppDataFile.mockResolvedValueOnce(undefined);
        mockDeleteAppDataFile.mockRejectedValueOnce(
          new DriveError(DriveErrorReason.Unknown, 'Drive delete failed (500)', 500),
        );

        const uploadResult = await runUpload();

        expect(uploadResult).toEqual({ success: true, accessToken: 'test-token' });
        expect(mockRecordError).toHaveBeenCalled();
      });

      it('deletes with a token refreshed during the upload', async () => {
        mockUploadAppDataFile
          .mockRejectedValueOnce(new DriveError(DriveErrorReason.Auth, 'expired', 401))
          .mockResolvedValueOnce(undefined);
        mockGetTokens.mockResolvedValue({ accessToken: 'refreshed-token', idToken: 't' });
        mockDeleteAppDataFile.mockResolvedValueOnce(undefined);

        const uploadResult = await runUpload();

        expect(mockDeleteAppDataFile).toHaveBeenCalledWith('file-123', 'refreshed-token');
        expect(uploadResult).toEqual({ success: true, accessToken: 'refreshed-token' });
      });
    });

    it('returns auth reason on upload 403', async () => {
      mockUploadAppDataFile.mockRejectedValueOnce(
        new DriveError(DriveErrorReason.Auth, 'Drive upload failed (403): Forbidden'),
      );

      const { result } = await renderHook(() => useGoogleDriveBackup());

      let uploadResult: Awaited<ReturnType<typeof result.current.upload>> | undefined;
      await act(async () => {
        uploadResult = await result.current.upload('{"test": true}', 'backup.json', mockSession);
      });

      expect(uploadResult).toEqual({ success: false, reason: DriveErrorReason.Auth });
      expect(mockRecordError).toHaveBeenCalledTimes(1);
    });

    it('returns unknown reason when the thrown error is not a DriveError', async () => {
      mockUploadAppDataFile.mockRejectedValueOnce(new Error('plain JS error'));

      const { result } = await renderHook(() => useGoogleDriveBackup());

      let uploadResult: Awaited<ReturnType<typeof result.current.upload>> | undefined;
      await act(async () => {
        uploadResult = await result.current.upload('{"test": true}', 'backup.json', mockSession);
      });

      expect(uploadResult).toEqual({
        success: false,
        reason: DriveErrorReason.Unknown,
      });
      expect(mockRecordError).toHaveBeenCalledTimes(1);
    });

    it('reports a DriveError to crashlytics as-is, preserving the original instance', async () => {
      const original = new DriveError(
        DriveErrorReason.Auth,
        'Drive upload failed (403): Forbidden',
      );
      mockUploadAppDataFile.mockRejectedValueOnce(original);

      const { result } = await renderHook(() => useGoogleDriveBackup());

      await act(async () => {
        await result.current.upload('{"test": true}', 'backup.json', mockSession);
      });

      expect(mockRecordError).toHaveBeenCalledWith(original);
    });

    it('downgrades transient DriveErrors (network/5xx/429) to a breadcrumb', async () => {
      mockUploadAppDataFile.mockRejectedValueOnce(
        new DriveError(DriveErrorReason.Transient, 'Drive network error: offline'),
      );

      const { result } = await renderHook(() => useGoogleDriveBackup());

      let uploadResult: Awaited<ReturnType<typeof result.current.upload>> | undefined;
      await act(async () => {
        uploadResult = await result.current.upload('{"test": true}', 'backup.json', mockSession);
      });

      expect(uploadResult).toEqual({ success: false, reason: DriveErrorReason.Transient });
      expect(mockRecordError).not.toHaveBeenCalled();
      expect(mockCrashlyticsLog).toHaveBeenCalledWith(
        expect.stringContaining('Drive network error'),
      );
    });

    it('wraps a generic Error with the upload operation context when reporting', async () => {
      mockUploadAppDataFile.mockRejectedValueOnce(new Error('plain JS error'));

      const { result } = await renderHook(() => useGoogleDriveBackup());

      await act(async () => {
        await result.current.upload('{"test": true}', 'backup.json', mockSession);
      });

      expect(mockRecordError).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'Drive upload failed: plain JS error',
        }),
      );
    });

    it('wraps a non-Error rejection with the upload operation context when reporting', async () => {
      mockUploadAppDataFile.mockRejectedValueOnce('string rejection');

      const { result } = await renderHook(() => useGoogleDriveBackup());

      await act(async () => {
        await result.current.upload('{"test": true}', 'backup.json', mockSession);
      });

      expect(mockRecordError).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'Drive upload failed: string rejection',
        }),
      );
    });
  });

  describe('listBackups', () => {
    it('signs in and returns entries with the access token', async () => {
      const entries = [
        { id: 'file-1', name: 'blink-spark-backup-blink-pubkey1.json' },
        { id: 'file-2', name: 'blink-spark-backup-blink-pubkey2.json' },
      ];
      mockListAppDataFiles.mockResolvedValueOnce(entries);

      const { result } = await renderHook(() => useGoogleDriveBackup());

      let listResult: Awaited<ReturnType<typeof result.current.listBackups>> | undefined;
      await act(async () => {
        listResult = await result.current.listBackups('blink-spark-backup-blink-');
      });

      expect(mockSignIn).toHaveBeenCalled();
      expect(mockListAppDataFiles).toHaveBeenCalledWith(
        'blink-spark-backup-blink-',
        'test-access-token',
      );
      expect(listResult).toEqual({
        success: true,
        entries,
        accessToken: 'test-access-token',
      });
    });

    it('returns empty entries when none match', async () => {
      mockListAppDataFiles.mockResolvedValueOnce([]);

      const { result } = await renderHook(() => useGoogleDriveBackup());

      let listResult: Awaited<ReturnType<typeof result.current.listBackups>> | undefined;
      await act(async () => {
        listResult = await result.current.listBackups('prefix-');
      });

      expect(listResult).toMatchObject({ success: true, entries: [] });
    });

    it('returns failure result on sign-in failure', async () => {
      mockSignIn.mockRejectedValueOnce(new Error('Sign in cancelled'));

      const { result } = await renderHook(() => useGoogleDriveBackup());

      let listResult: Awaited<ReturnType<typeof result.current.listBackups>> | undefined;
      await act(async () => {
        listResult = await result.current.listBackups('prefix-');
      });

      expect(listResult).toEqual({
        success: false,
        reason: DriveErrorReason.Unknown,
      });
      expect(mockRecordError).toHaveBeenCalledTimes(1);
    });
  });

  describe('downloadById', () => {
    it('returns content on success', async () => {
      mockDownloadAppDataFile.mockResolvedValueOnce('{"mnemonic":"words"}');

      const { result } = await renderHook(() => useGoogleDriveBackup());

      let downloadResult: Awaited<ReturnType<typeof result.current.downloadById>> | undefined;
      await act(async () => {
        downloadResult = await result.current.downloadById('file-1', 'token-abc');
      });

      expect(mockDownloadAppDataFile).toHaveBeenCalledWith('file-1', 'token-abc');
      expect(downloadResult).toEqual({
        success: true,
        content: '{"mnemonic":"words"}',
        accessToken: 'token-abc',
      });
    });

    it('returns not-found reason on 404', async () => {
      mockDownloadAppDataFile.mockRejectedValueOnce(
        new DriveError(DriveErrorReason.NotFound, 'Drive download failed (404)'),
      );

      const { result } = await renderHook(() => useGoogleDriveBackup());

      let downloadResult: Awaited<ReturnType<typeof result.current.downloadById>> | undefined;
      await act(async () => {
        downloadResult = await result.current.downloadById('file-1', 'token-abc');
      });

      expect(downloadResult).toEqual({
        success: false,
        reason: DriveErrorReason.NotFound,
      });
      expect(mockRecordError).toHaveBeenCalledTimes(1);
    });

    /** Carries no status, so it is not a refreshable token failure and passes straight
     *  through; the retry path has its own tests. */
    it('returns auth reason for an auth error with no status', async () => {
      mockDownloadAppDataFile.mockRejectedValueOnce(
        new DriveError(DriveErrorReason.Auth, 'Drive download failed (auth)'),
      );

      const { result } = await renderHook(() => useGoogleDriveBackup());

      let downloadResult: Awaited<ReturnType<typeof result.current.downloadById>> | undefined;
      await act(async () => {
        downloadResult = await result.current.downloadById('file-1', 'token-abc');
      });

      expect(downloadResult).toEqual({
        success: false,
        reason: DriveErrorReason.Auth,
      });
    });

    it('returns transient reason on network failure', async () => {
      mockDownloadAppDataFile.mockRejectedValueOnce(
        new DriveError(DriveErrorReason.Transient, 'Drive network error: offline'),
      );

      const { result } = await renderHook(() => useGoogleDriveBackup());

      let downloadResult: Awaited<ReturnType<typeof result.current.downloadById>> | undefined;
      await act(async () => {
        downloadResult = await result.current.downloadById('file-1', 'token-abc');
      });

      expect(downloadResult).toEqual({
        success: false,
        reason: DriveErrorReason.Transient,
      });
    });

    it('wraps a generic Error with the download operation context when reporting', async () => {
      mockDownloadAppDataFile.mockRejectedValueOnce(new Error('plain JS error'));

      const { result } = await renderHook(() => useGoogleDriveBackup());

      await act(async () => {
        await result.current.downloadById('file-1', 'token-abc');
      });

      expect(mockRecordError).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'Drive download failed: plain JS error',
        }),
      );
    });
  });

  describe('resolveErrorMessage', () => {
    const resolve = async (reason: CloudBackupErrorReason) => {
      const { result } = await renderHook(() => useGoogleDriveBackup());
      return result.current.resolveErrorMessage(reason, LL);
    };

    it('tells the user to grant storage access when the scope was declined', async () => {
      const message = await resolve(DriveErrorReason.PermissionDenied);

      expect(message).toContain('Google Drive');
      expect(message).not.toBe(
        LL.BackupScreen.CloudBackup.signInFailed({
          provider: LL.BackupScreen.BackupMethod.googleDrive(),
        }),
      );
    });

    it('keeps the network message for a transient failure', async () => {
      expect(await resolve(DriveErrorReason.Transient)).toBe(
        LL.BackupScreen.CloudBackup.networkError(),
      );
    });

    it('falls back to the generic sign-in message for other reasons', async () => {
      expect(await resolve(DriveErrorReason.Unknown)).toBe(
        LL.BackupScreen.CloudBackup.signInFailed({
          provider: LL.BackupScreen.BackupMethod.googleDrive(),
        }),
      );
    });
  });
});
