import { useDevScenario } from '@app/config/dev-scenario';
import { CloudBackupErrorReason, type CloudBackupHook } from '@app/types/cloud-backup';
import { Platform } from 'react-native';

import { useGoogleDriveBackup } from './use-google-drive-backup';
import { useICloudBackup } from './use-icloud-backup';

/* istanbul ignore next -- __DEV__ E2E scenario hook */
const DEV_MNEMONIC =
  'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';

/* istanbul ignore next -- __DEV__ E2E scenario helper */
const devPlainPayload = (walletIdentifier: string, lightningAddress: string) =>
  JSON.stringify({
    version: 1,
    walletIdentifier,
    lightningAddress,
    createdAt: 1735689600000,
    encrypted: false,
    mnemonic: DEV_MNEMONIC,
  });

/* istanbul ignore next -- __DEV__ E2E scenario helper */
const devEncryptedPayload = () =>
  JSON.stringify({
    version: 1,
    walletIdentifier: 'dev-wallet-enc',
    lightningAddress: 'satoshi@blink.sv',
    createdAt: 1735689600000,
    encrypted: true,
    kdf: { name: 'PBKDF2', iterations: 100000, digest: 'SHA-256', keyLen: 16 },
    cipher: 'AES-128-GCM',
    data: 'AAAAAAAAAAAAAAAAAAAAAA==',
    iv: 'AAAAAAAAAAAAAAAA',
    salt: 'AAAAAAAAAAAAAAAAAAAAAA==',
  });

/* istanbul ignore next -- __DEV__ E2E scenario helper */
const createDevCloudBackupHook = (
  scenario: string,
  fallback: CloudBackupHook,
): CloudBackupHook => ({
  loading: false,
  resolveErrorMessage: fallback.resolveErrorMessage,
  startSession: async () => {
    if (scenario === 'account:cloud:signin-fail') {
      return { success: false, reason: CloudBackupErrorReason.Auth };
    }
    return {
      success: true,
      session: {
        accessToken: 'dev-token',
        existingFileId: scenario === 'account:cloud:exists' ? 'dev-existing-1' : undefined,
      },
    };
  },
  upload: async () => ({ success: true, accessToken: 'dev-token' }),
  downloadById: async (fileId) => {
    if (scenario === 'account:cloud:restore-encrypted') {
      return { success: true, content: devEncryptedPayload(), accessToken: 'dev-token' };
    }
    if (fileId === 'dev-file-2') {
      return {
        success: true,
        content: devPlainPayload('dev-wallet-2', 'hal@blink.sv'),
        accessToken: 'dev-token',
      };
    }
    return {
      success: true,
      content: devPlainPayload('dev-wallet-1', 'satoshi@blink.sv'),
      accessToken: 'dev-token',
    };
  },
  listBackups: async () => {
    if (scenario === 'account:cloud:restore-none') {
      return { success: true, entries: [], accessToken: 'dev-token' };
    }
    if (scenario === 'account:cloud:restore-many') {
      return {
        success: true,
        entries: [
          { id: 'dev-file-1', name: 'blink-backup-1.json' },
          { id: 'dev-file-2', name: 'blink-backup-2.json' },
        ],
        accessToken: 'dev-token',
      };
    }
    return {
      success: true,
      entries: [{ id: 'dev-file-1', name: 'blink-backup-1.json' }],
      accessToken: 'dev-token',
    };
  },
});

/** Platform dispatcher: iOS uses iCloud, Android uses Google Drive. */
export const usePlatformCloudBackup = (): CloudBackupHook => {
  const driveBackup = useGoogleDriveBackup();
  const iCloudBackup = useICloudBackup();
  const devScenario = useDevScenario();
  const realHook = Platform.OS === 'ios' ? iCloudBackup : driveBackup;

  /* istanbul ignore next -- __DEV__ E2E scenario hook */
  if (__DEV__ && devScenario?.startsWith('account:cloud:')) {
    return createDevCloudBackupHook(devScenario, realHook);
  }
  return realHook;
};
