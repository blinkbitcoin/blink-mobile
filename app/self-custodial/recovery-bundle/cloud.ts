/**
 * Cloud sync for the encrypted recovery bundle. The event-driven refresh path
 * must never pop UI, so Android only uploads when a silent Google sign-in
 * succeeds (the user linked Drive for the seed backup); iCloud needs no
 * interaction. The bundle only syncs once the seed is backed up to the cloud,
 * so the provider has already been linked by then.
 */

import { CloudBackupErrorReason } from '@app/types/cloud-backup';
import {
  downloadAppDataFile as driveDownloadAppDataFile,
  findAppDataFile as driveFindAppDataFile,
  uploadAppDataFile as driveUploadAppDataFile,
} from '@app/utils/google-drive-client';
import { callDrive, configureGoogleSignIn } from '@app/utils/google-drive-session';
import {
  assertICloudAvailable,
  downloadAppDataFile as iCloudDownloadAppDataFile,
  findAppDataFile as iCloudFindAppDataFile,
  uploadAppDataFile as iCloudUploadAppDataFile,
} from '@app/utils/icloud-client';
import { GoogleSignin } from '@react-native-google-signin/google-signin';
import { Platform } from 'react-native';

export const getRecoveryBundleFilenamePrefix = (network: string): string =>
  `blink-spark-recovery-bundle-${network.toLowerCase()}-`;

export const getRecoveryBundleFilename = (network: string, walletIdentifier: string): string =>
  `${getRecoveryBundleFilenamePrefix(network)}${walletIdentifier}.json`;

export type SilentCloudResult =
  | { success: true }
  | {
      success: false;
      reason: CloudBackupErrorReason;
      /** The thrown original, so callers can report a systemic failure with
       * its real message/stack instead of just the mapped reason enum. */
      error?: unknown;
    };

const silentFailure = (err: unknown): Extract<SilentCloudResult, { success: false }> => {
  const reason =
    err && typeof err === 'object' && 'reason' in err
      ? (err.reason as CloudBackupErrorReason)
      : CloudBackupErrorReason.Unknown;
  return { success: false, reason, error: err };
};

const silentDriveAccessToken = async (): Promise<string | null> => {
  configureGoogleSignIn();
  if (!GoogleSignin.getCurrentUser()) {
    const silent = await GoogleSignin.signInSilently();
    if (silent.type !== 'success') return null;
  }
  const { accessToken } = await GoogleSignin.getTokens();
  return accessToken;
};

export type SilentCloudDownload =
  | {
      success: true;
      /** null when the file isn't there. */
      content: string | null;
      /** The file's id, for an upload that replaces it without looking it up again. */
      fileId: string | null;
    }
  | Extract<SilentCloudResult, { success: false }>;

/** Best-effort, non-interactive download of one file by name, like the upload below. */
export const attemptSilentCloudDownload = async (
  fileName: string,
): Promise<SilentCloudDownload> => {
  try {
    if (Platform.OS === 'ios') {
      await assertICloudAvailable();
      const fileId = (await iCloudFindAppDataFile(fileName)) ?? null;
      const content = fileId ? await iCloudDownloadAppDataFile(fileId) : null;
      return { success: true, content, fileId };
    }

    const accessToken = await silentDriveAccessToken();
    if (!accessToken) return { success: false, reason: CloudBackupErrorReason.Auth };
    const { value: fileId, token: freshToken } = await callDrive(accessToken, (token) =>
      driveFindAppDataFile(fileName, token),
    );
    if (!fileId) return { success: true, content: null, fileId: null };
    const { value: content } = await callDrive(freshToken, (token) =>
      driveDownloadAppDataFile(fileId, token),
    );
    return { success: true, content, fileId };
  } catch (err) {
    return silentFailure(err);
  }
};

/**
 * Best-effort, non-interactive upload. Auth failures are expected (user never
 * linked cloud backup) and reported as a reason, not thrown. `knownFileId` is the
 * Drive id a download just found (null: no file yet), which saves looking it up again.
 */
export const attemptSilentCloudUpload = async (
  content: string,
  fileName: string,
  knownFileId?: string | null,
): Promise<SilentCloudResult> => {
  try {
    if (Platform.OS === 'ios') {
      await assertICloudAvailable();
      await iCloudUploadAppDataFile({ content, fileName });
      return { success: true };
    }

    const accessToken = await silentDriveAccessToken();
    if (!accessToken) return { success: false, reason: CloudBackupErrorReason.Auth };
    // callDrive: the sign-in cache keeps handing back a token revoked
    // out-of-band; on a 401 it clears the cache and retries once with a fresh
    // token, so one revocation cannot permanently kill silent sync.
    const { value: existingId, token: freshToken } =
      knownFileId === undefined
        ? await callDrive(accessToken, (token) => driveFindAppDataFile(fileName, token))
        : { value: knownFileId ?? undefined, token: accessToken };
    await callDrive(freshToken, (token) =>
      driveUploadAppDataFile({ content, fileName, accessToken: token, existingId }),
    );
    return { success: true };
  } catch (err) {
    return silentFailure(err);
  }
};
