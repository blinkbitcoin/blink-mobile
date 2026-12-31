import {
  NotesToSelfSyncResult,
  resetNotesToSelfSyncForTests,
  syncTransactionNotesToSelf,
} from '@app/self-custodial/notes-to-self-backup/sync';
import {
  peekTransactionNotesToSelf,
  resetTransactionNotesToSelfCacheForTests,
  writeTransactionNoteToSelf,
} from '@app/self-custodial/storage/transaction-notes-to-self';
import { Network } from '@breeztech/breez-sdk-spark-react-native';

const mockRecordAppError = jest.fn();
jest.mock('@app/utils/error-reporting', () => ({
  recordAppError: (...args: unknown[]) => mockRecordAppError(...args),
}));

/** Reversible stand-in for AES-GCM, shared by the phone's store and the cloud file. */
jest.mock('@app/utils/crypto', () => ({
  generateRandomHexKey: () => 'phone-key',
  encryptAesGcm: (plainText: string, key: string) => ({
    iv: 'iv',
    data: JSON.stringify({ key, plainText }),
  }),
  decryptAesGcm: ({ data, key }: { data: string; key: string }) => {
    const parsed = JSON.parse(data);
    if (parsed.key !== key) throw new Error('auth tag mismatch');
    return parsed.plainText;
  },
}));

jest.mock('@app/self-custodial/recovery-bundle/identity', () => ({
  deriveIdentityKeyPair: async () => ({ publicKey: Uint8Array.from([2, 171]) }),
  deriveSeedEncryptionKeyHex: async (mnemonic: string) => `seed-key:${mnemonic}`,
}));

let mockIsCloudBackedUp = true;
jest.mock('@app/self-custodial/providers/backup-state', () => ({
  readBackupStateFor: async () => null,
  isCloudSeedBackupCompleted: () => mockIsCloudBackedUp,
}));

const mockDeletedAccounts = new Set<string>();
jest.mock('@app/self-custodial/recovery-bundle/refresh', () => ({
  isAccountDeletedForRefresh: (id: string) => mockDeletedAccounts.has(id),
  withAccountCloudLock: async (id: string, _network: unknown, op: () => Promise<unknown>) =>
    mockDeletedAccounts.has(id) ? undefined : op(),
}));

/** The cloud folder: file name → content. */
const cloud = new Map<string, string>();
let mockDownloadFails = false;
let mockUploadFails = false;
let mockDuringUpload: (() => Promise<void>) | undefined;
let mockDuringDownload: (() => void) | undefined;
const mockDownload = jest.fn();
const mockUpload = jest.fn();
jest.mock('@app/self-custodial/recovery-bundle/cloud', () => ({
  attemptSilentCloudDownload: async (fileName: string) => {
    mockDownload(fileName);
    mockDuringDownload?.();
    if (mockDownloadFails) return { success: false, reason: 'transient' };
    const content = cloud.get(fileName) ?? null;
    return { success: true, content, fileId: content === null ? null : fileName };
  },
  attemptSilentCloudUpload: async (
    content: string,
    fileName: string,
    knownFileId?: string | null,
  ) => {
    mockUpload(fileName, knownFileId);
    await mockDuringUpload?.();
    if (mockUploadFails) return { success: false, reason: 'auth' };
    cloud.set(fileName, content);
    return { success: true };
  },
}));

const keychain = new Map<string, string>();
let keychainFails = false;
jest.mock('@app/utils/storage/secure-store', () => ({
  secureRead: async (slot: string) => {
    if (keychainFails) return { status: 'failed', err: new Error('locked') };
    const value = keychain.get(slot);
    return value ? { status: 'found', value } : { status: 'absent' };
  },
  secureWrite: async (slot: string, value: string) => {
    keychain.set(slot, value);
    return true;
  },
  secureRemove: async (slot: string) => keychain.delete(slot),
}));

const files = new Map<string, string>();
/** Runs once, right after the phone's notes are next written. */
let mockAfterPhoneWrite: (() => void) | undefined;
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: async (key: string) => files.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      files.set(key, value);
      const after = mockAfterPhoneWrite;
      mockAfterPhoneWrite = undefined;
      after?.();
    },
    removeItem: async (key: string) => {
      files.delete(key);
    },
  },
}));

const ACCOUNT = 'account-1';
const MNEMONIC = 'seed words';
const CLOUD_FILE = 'blink-spark-transaction-notes-regtest-02ab.json';

const sync = (force = false) =>
  syncTransactionNotesToSelf({
    accountId: ACCOUNT,
    network: Network.Regtest,
    mnemonic: MNEMONIC,
    force,
  });

/** The phone's notes as the app would read them on its next launch. */
const phoneTexts = () => {
  const local = JSON.parse(
    JSON.parse(JSON.parse(files.get(`selfCustodialTransactionNotesToSelf:${ACCOUNT}`) ?? '{}').data)
      .plainText,
  );
  return Object.fromEntries(
    Object.entries(local.notes as Record<string, { text: string }>).map(([id, n]) => [id, n.text]),
  );
};
const phoneFile = () =>
  JSON.parse(
    JSON.parse(JSON.parse(files.get(`selfCustodialTransactionNotesToSelf:${ACCOUNT}`) ?? '{}').data)
      .plainText,
  );

const cloudNotes = () => {
  const envelope = JSON.parse(cloud.get(CLOUD_FILE) ?? '{}');
  return JSON.parse(JSON.parse(envelope.data).plainText).notes as Record<
    string,
    { text: string; updatedAt: number }
  >;
};
const cloudTexts = () =>
  Object.fromEntries(Object.entries(cloudNotes()).map(([id, n]) => [id, n.text]));

/** A new phone: the cloud stays, everything on the device is gone. */
const newPhone = () => {
  files.clear();
  keychain.clear();
  resetTransactionNotesToSelfCacheForTests();
  resetNotesToSelfSyncForTests();
};

describe('syncTransactionNotesToSelf', () => {
  let now = 1_000;
  beforeEach(() => {
    cloud.clear();
    files.clear();
    keychain.clear();
    keychainFails = false;
    mockIsCloudBackedUp = true;
    mockDownloadFails = false;
    mockUploadFails = false;
    mockDuringUpload = undefined;
    mockDuringDownload = undefined;
    mockAfterPhoneWrite = undefined;
    mockDeletedAccounts.clear();
    mockDownload.mockClear();
    mockUpload.mockClear();
    mockRecordAppError.mockClear();
    resetTransactionNotesToSelfCacheForTests();
    resetNotesToSelfSyncForTests();
    now = 1_000;
    jest.spyOn(Date, 'now').mockImplementation(() => (now += 1));
  });

  afterEach(() => jest.restoreAllMocks());

  it('does nothing for an account without a cloud seed backup', async () => {
    mockIsCloudBackedUp = false;
    await writeTransactionNoteToSelf(ACCOUNT, 'tx-1', 'Rent');

    expect(await sync()).toBe(NotesToSelfSyncResult.Skipped);
    expect(mockDownload).not.toHaveBeenCalled();
  });

  it('uploads every note written before cloud backup was turned on (US-4.16)', async () => {
    await writeTransactionNoteToSelf(ACCOUNT, 'tx-1', 'Rent');
    await writeTransactionNoteToSelf(ACCOUNT, 'tx-2', 'Coffee');

    expect(await sync()).toBe(NotesToSelfSyncResult.Synced);

    expect(cloudTexts()).toEqual({ 'tx-1': 'Rent', 'tx-2': 'Coffee' });
  });

  it("merges an older install's cloud file with newer notes on this phone (US-4.16)", async () => {
    await writeTransactionNoteToSelf(ACCOUNT, 'old-1', 'From before');
    await sync();
    newPhone();
    await writeTransactionNoteToSelf(ACCOUNT, 'new-1', 'Written today');

    await sync();

    expect(phoneTexts()).toEqual({ 'old-1': 'From before', 'new-1': 'Written today' });
    expect(cloudTexts()).toEqual({ 'old-1': 'From before', 'new-1': 'Written today' });
  });

  it('brings the notes back on a restore from the cloud, without uploading them again (US-4.15)', async () => {
    await writeTransactionNoteToSelf(ACCOUNT, 'tx-1', 'Rent March');
    await sync();
    newPhone();
    mockUpload.mockClear();

    expect(await sync()).toBe(NotesToSelfSyncResult.Synced);

    expect(phoneTexts()).toEqual({ 'tx-1': 'Rent March' });
    expect(peekTransactionNotesToSelf(ACCOUNT)?.notes['tx-1'].text).toBe('Rent March');
    expect(mockUpload).not.toHaveBeenCalled();
  });

  it('uploads to the file the download found, without looking it up again', async () => {
    await writeTransactionNoteToSelf(ACCOUNT, 'tx-1', 'Rent');
    await sync();
    expect(mockUpload).toHaveBeenLastCalledWith(CLOUD_FILE, null);

    await writeTransactionNoteToSelf(ACCOUNT, 'tx-2', 'Coffee');
    await sync();
    expect(mockUpload).toHaveBeenLastCalledWith(CLOUD_FILE, CLOUD_FILE);
  });

  it('restores normally when the cloud has no notes file, uploading no empty one', async () => {
    expect(await sync()).toBe(NotesToSelfSyncResult.Synced);

    expect(mockUpload).not.toHaveBeenCalled();
    expect(cloud.has(CLOUD_FILE)).toBe(false);
    expect(await sync()).toBe(NotesToSelfSyncResult.NotDue);
  });

  it("downloads when asked to even with nothing owed, bringing in another phone's notes", async () => {
    await writeTransactionNoteToSelf(ACCOUNT, 'tx-1', 'Phone A');
    await sync();
    const phoneA = new Map(files);
    const phoneAKeys = new Map(keychain);
    newPhone();
    await sync();
    await writeTransactionNoteToSelf(ACCOUNT, 'tx-2', 'Phone B');
    await sync();
    files.clear();
    for (const [k, v] of phoneA) files.set(k, v);
    keychain.clear();
    for (const [k, v] of phoneAKeys) keychain.set(k, v);
    resetTransactionNotesToSelfCacheForTests();

    expect(await sync()).toBe(NotesToSelfSyncResult.NotDue);
    expect(await sync(true)).toBe(NotesToSelfSyncResult.Synced);

    expect(phoneTexts()).toEqual({ 'tx-1': 'Phone A', 'tx-2': 'Phone B' });
  });

  it('asks the cloud nothing when no sync is owed', async () => {
    await writeTransactionNoteToSelf(ACCOUNT, 'tx-1', 'Rent');
    await sync();
    mockDownload.mockClear();

    expect(await sync()).toBe(NotesToSelfSyncResult.NotDue);
    expect(mockDownload).not.toHaveBeenCalled();
  });

  it('keeps a note written during an upload owed for the next sync (US-4.18)', async () => {
    await writeTransactionNoteToSelf(ACCOUNT, 'tx-1', 'Rent');
    mockDuringUpload = async () => {
      mockDuringUpload = undefined;
      await writeTransactionNoteToSelf(ACCOUNT, 'tx-2', 'Coffee');
    };

    await sync();
    expect(cloudTexts()).toEqual({ 'tx-1': 'Rent' });

    expect(await sync()).toBe(NotesToSelfSyncResult.Synced);
    expect(cloudTexts()).toEqual({ 'tx-1': 'Rent', 'tx-2': 'Coffee' });
  });

  it('keeps the note on the phone and the sync owed when an upload fails or never ends (CB1, CB10)', async () => {
    await writeTransactionNoteToSelf(ACCOUNT, 'tx-1', 'Rent');
    mockUploadFails = true;

    expect(await sync()).toBe(NotesToSelfSyncResult.Failed);
    expect(phoneTexts()).toEqual({ 'tx-1': 'Rent' });
    expect(phoneFile().cloudSyncedVersion).toBeUndefined();
    expect(mockRecordAppError).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({ expected: true }),
    );

    mockUploadFails = false;
    expect(await sync()).toBe(NotesToSelfSyncResult.Synced);
    expect(cloudTexts()).toEqual({ 'tx-1': 'Rent' });
  });

  it('stays owed when the download fails, as during a restore (CB5)', async () => {
    mockDownloadFails = true;

    expect(await sync()).toBe(NotesToSelfSyncResult.Failed);
    expect(mockUpload).not.toHaveBeenCalled();

    mockDownloadFails = false;
    expect(await sync()).toBe(NotesToSelfSyncResult.Synced);
  });

  it("never reads or overwrites a cloud file it can't decrypt, and stops for the session (CB4)", async () => {
    const unreadable = JSON.stringify({ schema: 'blink.transaction-notes-backup.v2' });
    cloud.set(CLOUD_FILE, unreadable);
    await writeTransactionNoteToSelf(ACCOUNT, 'tx-1', 'Rent');

    expect(await sync()).toBe(NotesToSelfSyncResult.Blocked);
    expect(await sync()).toBe(NotesToSelfSyncResult.Blocked);

    expect(cloud.get(CLOUD_FILE)).toBe(unreadable);
    expect(mockDownload).toHaveBeenCalledTimes(1);
    expect(phoneTexts()).toEqual({ 'tx-1': 'Rent' });
    expect(mockRecordAppError).toHaveBeenCalledWith(
      expect.objectContaining({ reason: 'unsupported-schema' }),
      expect.anything(),
    );
  });

  it('uploads the full map again after the user deleted the cloud file (CB6)', async () => {
    await writeTransactionNoteToSelf(ACCOUNT, 'tx-1', 'Rent');
    await sync();
    cloud.clear();
    await writeTransactionNoteToSelf(ACCOUNT, 'tx-2', 'Coffee');

    await sync();

    expect(cloudTexts()).toEqual({ 'tx-1': 'Rent', 'tx-2': 'Coffee' });
  });

  it("reads and uploads nothing while the phone's keychain is locked (CB7)", async () => {
    await writeTransactionNoteToSelf(ACCOUNT, 'tx-1', 'Rent');
    resetTransactionNotesToSelfCacheForTests();
    keychainFails = true;

    expect(await sync()).toBe(NotesToSelfSyncResult.Skipped);
    expect(mockDownload).not.toHaveBeenCalled();
  });

  it('writes and uploads nothing once the account is marked deleted mid-sync (CB8)', async () => {
    await writeTransactionNoteToSelf(ACCOUNT, 'tx-1', 'Rent');
    const before = files.get(`selfCustodialTransactionNotesToSelf:${ACCOUNT}`);
    mockDuringDownload = () => mockDeletedAccounts.add(ACCOUNT);
    mockUpload.mockClear();

    expect(await sync()).toBe(NotesToSelfSyncResult.Skipped);
    expect(mockUpload).not.toHaveBeenCalled();
    expect(files.get(`selfCustodialTransactionNotesToSelf:${ACCOUNT}`)).toBe(before);
  });

  it('uploads nothing when the account is marked deleted while the merge is saved (CB8)', async () => {
    await writeTransactionNoteToSelf(ACCOUNT, 'tx-1', 'Rent');
    await sync();
    newPhone();
    await writeTransactionNoteToSelf(ACCOUNT, 'tx-2', 'Coffee');
    mockAfterPhoneWrite = undefined;
    mockDuringDownload = () => {
      mockAfterPhoneWrite = () => mockDeletedAccounts.add(ACCOUNT);
    };
    mockUpload.mockClear();

    expect(await sync()).toBe(NotesToSelfSyncResult.Skipped);
    expect(mockUpload).not.toHaveBeenCalled();
  });

  it('keeps a note cleared on one phone cleared after a restore on another (US-4.19)', async () => {
    await writeTransactionNoteToSelf(ACCOUNT, 'tx-1', 'Rent March');
    await sync();
    await writeTransactionNoteToSelf(ACCOUNT, 'tx-1', '');
    await sync();
    newPhone();

    await sync();

    expect(phoneTexts()).toEqual({ 'tx-1': '' });
  });

  it('merges two phones on one wallet: the newer edit of each note wins (CB9)', async () => {
    await writeTransactionNoteToSelf(ACCOUNT, 'tx-1', 'Phone A first');
    await writeTransactionNoteToSelf(ACCOUNT, 'tx-2', 'Phone A');
    await sync();
    const phoneA = new Map(files);
    const phoneAKeys = new Map(keychain);

    newPhone();
    await sync();
    await writeTransactionNoteToSelf(ACCOUNT, 'tx-1', 'Phone B later');
    await sync();

    files.clear();
    for (const [k, v] of phoneA) files.set(k, v);
    keychain.clear();
    for (const [k, v] of phoneAKeys) keychain.set(k, v);
    resetTransactionNotesToSelfCacheForTests();
    await writeTransactionNoteToSelf(ACCOUNT, 'tx-3', 'Phone A again');
    await sync();

    expect(phoneTexts()).toEqual({
      'tx-1': 'Phone B later',
      'tx-2': 'Phone A',
      'tx-3': 'Phone A again',
    });
    expect(cloudTexts()).toEqual(phoneTexts());
  });

  it('never throws: an unexpected failure is recorded and leaves the sync owed', async () => {
    await writeTransactionNoteToSelf(ACCOUNT, 'tx-1', 'Rent');
    mockDuringDownload = () => {
      throw new Error('boom');
    };

    expect(await sync()).toBe(NotesToSelfSyncResult.Failed);
    expect(mockRecordAppError).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'boom' }),
      expect.objectContaining({ dedupKey: 'notes-to-self-cloud-sync' }),
    );
  });

  it('does nothing once the account is marked deleted', async () => {
    mockDeletedAccounts.add(ACCOUNT);

    expect(await sync()).toBe(NotesToSelfSyncResult.Skipped);
    expect(mockDownload).not.toHaveBeenCalled();
  });
});
