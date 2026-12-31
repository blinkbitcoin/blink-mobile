import {
  isTransactionNotesToSelfSyncDue,
  markTransactionNotesToSelfCloudSynced,
  mergeCloudTransactionNotesToSelf,
  mergeTransactionNotesToSelf,
  onTransactionNoteToSelfSaved,
  peekTransactionNotesToSelf,
  preloadTransactionNotesToSelf,
  readTransactionNotesToSelf,
  removeTransactionNotesToSelf,
  resetTransactionNotesToSelfCacheForTests,
  subscribeTransactionNotesToSelf,
  type TransactionNotesToSelf,
  writeTransactionNoteToSelf,
} from '@app/self-custodial/storage/transaction-notes-to-self';

const mockRecordAppError = jest.fn();
jest.mock('@app/utils/error-reporting', () => ({
  recordAppError: (...args: unknown[]) => mockRecordAppError(...args),
}));

/** Reversible stand-in for AES-GCM: the "ciphertext" carries its key, so a wrong key fails. */
jest.mock('@app/utils/crypto', () => ({
  generateRandomHexKey: () => 'key-1',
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

const keychain = new Map<string, string>();
let keychainFails = false;
let keychainReads = 0;
jest.mock('@app/utils/storage/secure-store', () => ({
  secureRead: async (slot: string) => {
    keychainReads += 1;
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
/** Holds the next file read after it has read, so it hands back what was there before. */
let holdNextFileRead: Promise<void> | undefined;
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: async (key: string) => {
      const value = files.get(key) ?? null;
      const hold = holdNextFileRead;
      holdNextFileRead = undefined;
      if (hold) await hold;
      return value;
    },
    setItem: async (key: string, value: string) => {
      files.set(key, value);
    },
    removeItem: async (key: string) => {
      files.delete(key);
    },
  },
}));

const ACCOUNT = 'account-1';
const FILE = `selfCustodialTransactionNotesToSelf:${ACCOUNT}`;
const KEY_SLOT = `selfCustodialTransactionNotesToSelfKey:${ACCOUNT}`;

/** The text of each note, markers included, for short assertions. */
const textsOf = (notesToSelf: TransactionNotesToSelf | undefined) =>
  notesToSelf &&
  Object.fromEntries(Object.entries(notesToSelf.notes).map(([id, note]) => [id, note.text]));

/** What the file holds once decrypted by the stand-in above. */
const fileContent = () =>
  JSON.parse(JSON.parse(JSON.parse(files.get(FILE) ?? '{}').data).plainText);

const holdFileRead = () => {
  let release = () => {};
  holdNextFileRead = new Promise<void>((resolve) => {
    release = resolve;
  });
  return release;
};

describe('self-custodial transaction notes to self', () => {
  let now = 1_000;
  beforeEach(async () => {
    keychain.clear();
    files.clear();
    keychainFails = false;
    keychainReads = 0;
    holdNextFileRead = undefined;
    now = 1_000;
    jest.spyOn(Date, 'now').mockImplementation(() => now);
    mockRecordAppError.mockClear();
    resetTransactionNotesToSelfCacheForTests();
  });

  afterEach(async () => jest.restoreAllMocks());

  /** What a fresh launch sees: only the device's storage, nothing read yet. */
  const relaunch = () => resetTransactionNotesToSelfCacheForTests();

  it('reads back what it wrote, with its time, and never stores the text in the clear', async () => {
    expect(await writeTransactionNoteToSelf(ACCOUNT, 'tx-1', 'Rent')).toBe(true);
    relaunch();

    expect(await readTransactionNotesToSelf(ACCOUNT)).toEqual({
      version: 1,
      notes: { 'tx-1': { text: 'Rent', updatedAt: 1_000 } },
    });
    expect(keychain.get(KEY_SLOT)).toBe('key-1');
    expect(JSON.parse(files.get(FILE) ?? '{}').iv).toBe('iv');
  });

  it("keeps each account's notes to self apart", async () => {
    await writeTransactionNoteToSelf(ACCOUNT, 'tx-1', 'Rent');
    await writeTransactionNoteToSelf('account-2', 'tx-1', 'Coffee');

    expect(textsOf(await readTransactionNotesToSelf(ACCOUNT))).toEqual({ 'tx-1': 'Rent' });
    expect(textsOf(await readTransactionNotesToSelf('account-2'))).toEqual({
      'tx-1': 'Coffee',
    });
  });

  it('keeps a cleared note to self as an empty marker with the time it was cleared', async () => {
    await writeTransactionNoteToSelf(ACCOUNT, 'tx-1', 'Rent');
    now = 2_000;

    await writeTransactionNoteToSelf(ACCOUNT, 'tx-1', '');
    relaunch();

    expect((await readTransactionNotesToSelf(ACCOUNT))?.notes['tx-1']).toEqual({
      text: '',
      updatedAt: 2_000,
    });
  });

  it('raises the version with every save, in the same write as the note', async () => {
    await writeTransactionNoteToSelf(ACCOUNT, 'tx-1', 'Rent');
    await writeTransactionNoteToSelf(ACCOUNT, 'tx-2', 'Coffee');
    await writeTransactionNoteToSelf(ACCOUNT, 'tx-1', '');

    expect(fileContent().version).toBe(3);
    expect(fileContent().notes['tx-1']).toEqual({ text: '', updatedAt: 1_000 + 1 });
  });

  it('writes nothing for an unchanged note to self', async () => {
    await writeTransactionNoteToSelf(ACCOUNT, 'tx-1', 'Rent');
    const before = files.get(FILE);

    expect(await writeTransactionNoteToSelf(ACCOUNT, 'tx-1', 'Rent')).toBe(true);

    expect(files.get(FILE)).toBe(before);
  });

  it('dates an edit after the last one even when the clock went back', async () => {
    now = 5_000;
    await writeTransactionNoteToSelf(ACCOUNT, 'tx-1', 'Rent');
    now = 4_000;

    await writeTransactionNoteToSelf(ACCOUNT, 'tx-1', 'Rent March');

    expect(fileContent().notes['tx-1'].updatedAt).toBe(5_001);
  });

  it('reads notes saved without a time as the oldest', async () => {
    keychain.set(KEY_SLOT, 'key-1');
    files.set(
      FILE,
      JSON.stringify({
        iv: 'iv',
        data: JSON.stringify({
          key: 'key-1',
          plainText: JSON.stringify({ 'tx-1': 'Rent' }),
        }),
      }),
    );

    expect(await readTransactionNotesToSelf(ACCOUNT)).toEqual({
      version: 0,
      notes: { 'tx-1': { text: 'Rent', updatedAt: 0 } },
    });
  });

  it('lands two quick edits in order, neither over the other', async () => {
    await Promise.all([
      writeTransactionNoteToSelf(ACCOUNT, 'tx-1', 'Rent'),
      writeTransactionNoteToSelf(ACCOUNT, 'tx-2', 'Coffee'),
    ]);

    expect(textsOf(await readTransactionNotesToSelf(ACCOUNT))).toEqual({
      'tx-1': 'Rent',
      'tx-2': 'Coffee',
    });
  });

  it("is unavailable while the keychain can't be read, and writes nothing (L6)", async () => {
    await writeTransactionNoteToSelf(ACCOUNT, 'tx-1', 'Rent');
    const before = files.get(FILE);
    keychainFails = true;
    relaunch();

    expect(await readTransactionNotesToSelf(ACCOUNT)).toBeUndefined();
    expect(await writeTransactionNoteToSelf(ACCOUNT, 'tx-2', 'Coffee')).toBe(false);
    expect(files.get(FILE)).toBe(before);
    expect(keychain.get(KEY_SLOT)).toBe('key-1');
  });

  it('drops a file whose key is gone and starts again (L7)', async () => {
    await writeTransactionNoteToSelf(ACCOUNT, 'tx-1', 'Rent');
    keychain.clear();
    relaunch();

    expect(await readTransactionNotesToSelf(ACCOUNT)).toEqual({ version: 0, notes: {} });
    expect(files.has(FILE)).toBe(false);

    expect(await writeTransactionNoteToSelf(ACCOUNT, 'tx-2', 'Coffee')).toBe(true);
    expect(textsOf(await readTransactionNotesToSelf(ACCOUNT))).toEqual({
      'tx-2': 'Coffee',
    });
  });

  it("records a file that won't decrypt and never writes over it (L8)", async () => {
    await writeTransactionNoteToSelf(ACCOUNT, 'tx-1', 'Rent');
    const before = files.get(FILE);
    keychain.set(KEY_SLOT, 'another-key');
    relaunch();

    expect(await readTransactionNotesToSelf(ACCOUNT)).toBeUndefined();
    expect(mockRecordAppError).toHaveBeenCalled();
    expect(await writeTransactionNoteToSelf(ACCOUNT, 'tx-2', 'Coffee')).toBe(false);
    expect(files.get(FILE)).toBe(before);
  });

  it('never writes over a file that decrypts to something else', async () => {
    keychain.set(KEY_SLOT, 'key-1');
    const odd = JSON.stringify({
      iv: 'iv',
      data: JSON.stringify({
        key: 'key-1',
        plainText: JSON.stringify({ version: -1, notes: {} }),
      }),
    });
    files.set(FILE, odd);

    expect(await readTransactionNotesToSelf(ACCOUNT)).toBeUndefined();
    expect(await writeTransactionNoteToSelf(ACCOUNT, 'tx-1', 'Rent')).toBe(false);
    expect(files.get(FILE)).toBe(odd);
  });

  it('creates no key just to clear a note to self that was never stored', async () => {
    expect(await writeTransactionNoteToSelf(ACCOUNT, 'tx-1', '')).toBe(true);

    expect(keychain.size).toBe(0);
    expect(files.size).toBe(0);
  });

  it('erases the notes to self and their key with the wallet', async () => {
    await writeTransactionNoteToSelf(ACCOUNT, 'tx-1', 'Rent');

    await removeTransactionNotesToSelf(ACCOUNT);

    expect(files.has(FILE)).toBe(false);
    expect(keychain.has(KEY_SLOT)).toBe(false);
    expect(peekTransactionNotesToSelf(ACCOUNT)).toBeUndefined();
  });

  describe('its listeners', () => {
    it('are told the account when its notes to self are read, written or erased', async () => {
      await writeTransactionNoteToSelf(ACCOUNT, 'tx-1', 'Rent');
      relaunch();
      const listener = jest.fn();
      subscribeTransactionNotesToSelf(listener);

      await preloadTransactionNotesToSelf(ACCOUNT);
      expect(listener).toHaveBeenLastCalledWith(ACCOUNT);

      await writeTransactionNoteToSelf(ACCOUNT, 'tx-2', 'Coffee');
      expect(listener).toHaveBeenCalledTimes(2);
      // Told after the cache holds the write, so a reader sees it
      expect(textsOf(peekTransactionNotesToSelf(ACCOUNT))).toEqual({
        'tx-1': 'Rent',
        'tx-2': 'Coffee',
      });

      await removeTransactionNotesToSelf(ACCOUNT);
      expect(listener.mock.calls.length).toBeGreaterThan(2);
      expect(peekTransactionNotesToSelf(ACCOUNT)).toBeUndefined();
    });

    it('are told when a cloud merge brings notes, though no note was saved by the user', async () => {
      await writeTransactionNoteToSelf(ACCOUNT, 'tx-1', 'Rent');
      const changed = jest.fn();
      const saved = jest.fn();
      subscribeTransactionNotesToSelf(changed);
      const stopSaved = onTransactionNoteToSelfSaved(saved);

      await mergeCloudTransactionNotesToSelf(
        ACCOUNT,
        { 'tx-9': { text: 'From the cloud', updatedAt: 1 } },
        () => false,
      );
      stopSaved();

      expect(changed).toHaveBeenCalledWith(ACCOUNT);
      // A merge is not a save: telling the upload would send the cloud its own notes back
      expect(saved).not.toHaveBeenCalled();
    });

    it('are not told once they unsubscribe', async () => {
      const listener = jest.fn();
      const unsubscribe = subscribeTransactionNotesToSelf(listener);
      unsubscribe();

      await writeTransactionNoteToSelf(ACCOUNT, 'tx-1', 'Rent');

      expect(listener).not.toHaveBeenCalled();
    });
  });

  describe('the session cache', () => {
    it('holds nothing until the notes to self are read', async () => {
      await writeTransactionNoteToSelf(ACCOUNT, 'tx-1', 'Rent');
      relaunch();

      expect(peekTransactionNotesToSelf(ACCOUNT)).toBeUndefined();

      await preloadTransactionNotesToSelf(ACCOUNT);

      expect(textsOf(peekTransactionNotesToSelf(ACCOUNT))).toEqual({ 'tx-1': 'Rent' });
    });

    it('reads the keychain once a session, however many screens ask', async () => {
      await writeTransactionNoteToSelf(ACCOUNT, 'tx-1', 'Rent');
      relaunch();
      keychainReads = 0;

      await Promise.all([
        preloadTransactionNotesToSelf(ACCOUNT),
        readTransactionNotesToSelf(ACCOUNT),
        readTransactionNotesToSelf(ACCOUNT),
      ]);
      await readTransactionNotesToSelf(ACCOUNT);

      expect(keychainReads).toBe(1);
    });

    it('never keeps the key: a write reads it from the keychain again', async () => {
      await writeTransactionNoteToSelf(ACCOUNT, 'tx-1', 'Rent');
      keychainReads = 0;

      await writeTransactionNoteToSelf(ACCOUNT, 'tx-2', 'Coffee');

      expect(keychainReads).toBe(1);
    });

    it('lets no read that started before a write put the old notes to self back', async () => {
      await writeTransactionNoteToSelf(ACCOUNT, 'tx-1', 'Rent');
      relaunch();

      const release = holdFileRead();
      const preload = preloadTransactionNotesToSelf(ACCOUNT);
      await writeTransactionNoteToSelf(ACCOUNT, 'tx-2', 'Coffee');
      release();
      await preload;

      expect(textsOf(peekTransactionNotesToSelf(ACCOUNT))).toEqual({
        'tx-1': 'Rent',
        'tx-2': 'Coffee',
      });
    });

    it('keeps every write in step', async () => {
      await writeTransactionNoteToSelf(ACCOUNT, 'tx-1', 'Rent');
      await writeTransactionNoteToSelf(ACCOUNT, 'tx-2', 'Coffee');
      await writeTransactionNoteToSelf(ACCOUNT, 'tx-1', '');

      expect(peekTransactionNotesToSelf(ACCOUNT)).toEqual(fileContent());
    });

    it("keeps nothing it couldn't read, and tries again next time", async () => {
      await writeTransactionNoteToSelf(ACCOUNT, 'tx-1', 'Rent');
      relaunch();
      keychainFails = true;

      await preloadTransactionNotesToSelf(ACCOUNT);
      expect(peekTransactionNotesToSelf(ACCOUNT)).toBeUndefined();

      keychainFails = false;
      expect(textsOf(await readTransactionNotesToSelf(ACCOUNT))).toEqual({
        'tx-1': 'Rent',
      });
    });

    it('forgets the notes to self as soon as the erase is asked for', async () => {
      await writeTransactionNoteToSelf(ACCOUNT, 'tx-1', 'Rent');

      const removal = removeTransactionNotesToSelf(ACCOUNT);

      expect(peekTransactionNotesToSelf(ACCOUNT)).toBeUndefined();
      await removal;
    });

    it("erases after a save still landing, so the save can't bring the notes to self back", async () => {
      const save = writeTransactionNoteToSelf(ACCOUNT, 'tx-1', 'Rent');
      const removal = removeTransactionNotesToSelf(ACCOUNT);
      await Promise.all([save, removal]);

      expect(files.has(FILE)).toBe(false);
      expect(keychain.has(KEY_SLOT)).toBe(false);
      expect(peekTransactionNotesToSelf(ACCOUNT)).toBeUndefined();
    });

    it('drops a read still in flight when the wallet is erased', async () => {
      await writeTransactionNoteToSelf(ACCOUNT, 'tx-1', 'Rent');
      relaunch();

      const release = holdFileRead();
      const preload = preloadTransactionNotesToSelf(ACCOUNT);
      await removeTransactionNotesToSelf(ACCOUNT);
      release();
      await preload;

      expect(peekTransactionNotesToSelf(ACCOUNT)).toBeUndefined();
    });
  });

  describe("the cloud backup's side", () => {
    const notCancelled = () => false;

    it("merges per payment: the newer edit wins, markers count, a tie keeps this device's", () => {
      const local = {
        a: { text: 'phone', updatedAt: 5 },
        b: { text: 'phone', updatedAt: 5 },
        c: { text: 'kept', updatedAt: 5 },
      };
      const cloud = {
        a: { text: 'cloud', updatedAt: 9 },
        b: { text: '', updatedAt: 6 },
        c: { text: 'cloud', updatedAt: 5 },
        d: { text: 'only in cloud', updatedAt: 1 },
      };

      expect(mergeTransactionNotesToSelf(local, cloud)).toEqual({
        a: { text: 'cloud', updatedAt: 9 },
        b: { text: '', updatedAt: 6 },
        c: { text: 'kept', updatedAt: 5 },
        d: { text: 'only in cloud', updatedAt: 1 },
      });
    });

    it('owes a sync until one is confirmed, and again after every save', async () => {
      await writeTransactionNoteToSelf(ACCOUNT, 'tx-1', 'Rent');
      expect(isTransactionNotesToSelfSyncDue(fileContent())).toBe(true);

      await markTransactionNotesToSelfCloudSynced(ACCOUNT, 1, notCancelled);
      expect(isTransactionNotesToSelfSyncDue(fileContent())).toBe(false);

      await writeTransactionNoteToSelf(ACCOUNT, 'tx-2', 'Coffee');
      expect(isTransactionNotesToSelfSyncDue(fileContent())).toBe(true);
    });

    it("owes the first sync on a fresh install, so a restore pulls the cloud's notes", () => {
      expect(isTransactionNotesToSelfSyncDue({ version: 0, notes: {} })).toBe(true);
    });

    it('keeps a save made during an upload owed', async () => {
      await writeTransactionNoteToSelf(ACCOUNT, 'tx-1', 'Rent');
      const uploadedVersion = fileContent().version;
      await writeTransactionNoteToSelf(ACCOUNT, 'tx-2', 'Coffee');

      await markTransactionNotesToSelfCloudSynced(ACCOUNT, uploadedVersion, notCancelled);

      expect(fileContent().cloudSyncedVersion).toBe(1);
      expect(isTransactionNotesToSelfSyncDue(fileContent())).toBe(true);
    });

    it('never moves the synced version back', async () => {
      await writeTransactionNoteToSelf(ACCOUNT, 'tx-1', 'Rent');
      await writeTransactionNoteToSelf(ACCOUNT, 'tx-2', 'Coffee');
      await markTransactionNotesToSelfCloudSynced(ACCOUNT, 2, notCancelled);

      await markTransactionNotesToSelfCloudSynced(ACCOUNT, 1, notCancelled);

      expect(fileContent().cloudSyncedVersion).toBe(2);
    });

    it('stores what the cloud adds, raising the version, and answers what to upload', async () => {
      await writeTransactionNoteToSelf(ACCOUNT, 'tx-1', 'Rent');

      const merged = await mergeCloudTransactionNotesToSelf(
        ACCOUNT,
        { 'tx-9': { text: 'From the cloud', updatedAt: 1 } },
        notCancelled,
      );

      expect(textsOf(merged)).toEqual({ 'tx-1': 'Rent', 'tx-9': 'From the cloud' });
      expect(merged?.version).toBe(2);
      expect(fileContent()).toEqual(merged);
      expect(peekTransactionNotesToSelf(ACCOUNT)).toEqual(merged);
    });

    it('writes nothing when the cloud adds nothing', async () => {
      await writeTransactionNoteToSelf(ACCOUNT, 'tx-1', 'Rent');
      const before = files.get(FILE);

      const merged = await mergeCloudTransactionNotesToSelf(
        ACCOUNT,
        { 'tx-1': { text: 'Older', updatedAt: 1 } },
        notCancelled,
      );

      expect(merged?.version).toBe(1);
      expect(files.get(FILE)).toBe(before);
    });

    it('queues the merge with the saves, so neither is lost', async () => {
      await Promise.all([
        writeTransactionNoteToSelf(ACCOUNT, 'tx-1', 'Rent'),
        mergeCloudTransactionNotesToSelf(
          ACCOUNT,
          { 'tx-9': { text: 'From the cloud', updatedAt: 1 } },
          notCancelled,
        ),
        writeTransactionNoteToSelf(ACCOUNT, 'tx-2', 'Coffee'),
      ]);

      expect(textsOf(fileContent())).toEqual({
        'tx-1': 'Rent',
        'tx-2': 'Coffee',
        'tx-9': 'From the cloud',
      });
    });

    it('writes nothing once cancelled (the account is being deleted)', async () => {
      expect(
        await mergeCloudTransactionNotesToSelf(
          ACCOUNT,
          { 'tx-9': { text: 'From the cloud', updatedAt: 1 } },
          () => true,
        ),
      ).toBeUndefined();
      expect(await markTransactionNotesToSelfCloudSynced(ACCOUNT, 0, () => true)).toBe(false);

      expect(files.size).toBe(0);
      expect(keychain.size).toBe(0);
    });

    it("merges nothing and records nothing while the keychain can't be read", async () => {
      await writeTransactionNoteToSelf(ACCOUNT, 'tx-1', 'Rent');
      const before = files.get(FILE);
      keychainFails = true;

      expect(
        await mergeCloudTransactionNotesToSelf(
          ACCOUNT,
          { 'tx-9': { text: 'x', updatedAt: 1 } },
          notCancelled,
        ),
      ).toBeUndefined();
      expect(await markTransactionNotesToSelfCloudSynced(ACCOUNT, 1, notCancelled)).toBe(false);
      expect(files.get(FILE)).toBe(before);
    });

    it('tells listeners about each saved note, never about a merge or a skipped save', async () => {
      const saved = jest.fn();
      const stop = onTransactionNoteToSelfSaved(saved);

      await writeTransactionNoteToSelf(ACCOUNT, 'tx-1', 'Rent');
      await writeTransactionNoteToSelf(ACCOUNT, 'tx-1', 'Rent');
      await mergeCloudTransactionNotesToSelf(
        ACCOUNT,
        { 'tx-9': { text: 'x', updatedAt: 1 } },
        notCancelled,
      );
      stop();
      await writeTransactionNoteToSelf(ACCOUNT, 'tx-2', 'Coffee');

      expect(saved).toHaveBeenCalledTimes(1);
      expect(saved).toHaveBeenCalledWith(ACCOUNT);
    });
  });
});
