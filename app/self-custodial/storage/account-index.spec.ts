const mockGetItem = jest.fn();
const mockSetItem = jest.fn();
const mockGetMnemonicForAccount = jest.fn();

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: (...args: unknown[]) => mockGetItem(...args),
    setItem: (...args: unknown[]) => mockSetItem(...args),
  },
}));

jest.mock('@app/utils/storage/secureStorage', () => ({
  __esModule: true,
  default: {
    getMnemonicForAccount: (...args: unknown[]) => mockGetMnemonicForAccount(...args),
  },
}));

const mockRecordError = jest.fn();
jest.mock('@react-native-firebase/crashlytics', () =>
  jest.requireActual('@mocks/firebase-modular').fromNamespaced('getCrashlytics', () => ({
    recordError: (...args: unknown[]) => mockRecordError(...args),
    log: jest.fn(),
  })),
);

import {
  addSelfCustodialAccountId,
  findSelfCustodialAccountByMnemonic,
  getSelfCustodialLightningAddress,
  listSelfCustodialAccounts,
  readStoredWalletPresence,
  removeSelfCustodialAccountId,
  type SelfCustodialAccountEntry,
  StorageReadStatus,
  StoredWalletPresence,
  setSelfCustodialLightningAddress,
} from '@app/self-custodial/storage/account-index';

const ACCOUNT_INDEX_KEY = 'selfCustodialAccountIndex';
const LEGACY_ID_LIST_KEY = 'selfCustodialAccountIds';

const setIndex = (entries: SelfCustodialAccountEntry[]) => {
  mockGetItem.mockImplementation((key: string) =>
    key === ACCOUNT_INDEX_KEY ? Promise.resolve(JSON.stringify(entries)) : Promise.resolve(null),
  );
};

const setLegacyOnly = (ids: string[]) => {
  mockGetItem.mockImplementation((key: string) => {
    if (key === ACCOUNT_INDEX_KEY) return Promise.resolve(null);
    if (key === LEGACY_ID_LIST_KEY) return Promise.resolve(JSON.stringify(ids));
    return Promise.resolve(null);
  });
};

describe('self-custodial account-index', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSetItem.mockResolvedValue(undefined);
    mockGetItem.mockResolvedValue(null);
  });

  describe('listSelfCustodialAccounts', () => {
    it('returns ok with parsed entries from the canonical index', async () => {
      setIndex([
        { id: 'a1', lightningAddress: null },
        { id: 'a2', lightningAddress: 'alice@blink.sv' },
      ]);

      const result = await listSelfCustodialAccounts();

      expect(result).toEqual({
        status: StorageReadStatus.Ok,
        entries: [
          { id: 'a1', lightningAddress: null },
          { id: 'a2', lightningAddress: 'alice@blink.sv' },
        ],
      });
    });

    it('filters out malformed entries', async () => {
      mockGetItem.mockResolvedValueOnce(
        JSON.stringify([
          { id: 'a1', lightningAddress: null },
          { id: 42 }, // bad id type
          { lightningAddress: 'x' }, // missing id
          { id: 'a2', lightningAddress: 'alice' },
        ]),
      );

      const result = await listSelfCustodialAccounts();

      expect(result.status).toBe(StorageReadStatus.Ok);
      if (result.status === StorageReadStatus.Ok) {
        expect(result.entries).toEqual([
          { id: 'a1', lightningAddress: null },
          { id: 'a2', lightningAddress: 'alice' },
        ]);
      }
    });

    it('migrates legacy id-only list and persists the canonical index', async () => {
      setLegacyOnly(['legacy-a', 'legacy-b']);

      const result = await listSelfCustodialAccounts();

      expect(result).toEqual({
        status: StorageReadStatus.Ok,
        entries: [
          { id: 'legacy-a', lightningAddress: null },
          { id: 'legacy-b', lightningAddress: null },
        ],
      });
      expect(mockSetItem).toHaveBeenCalledWith(
        ACCOUNT_INDEX_KEY,
        JSON.stringify([
          { id: 'legacy-a', lightningAddress: null },
          { id: 'legacy-b', lightningAddress: null },
        ]),
      );
    });

    it('ignores non-string entries from the legacy list', async () => {
      setLegacyOnly(['legacy-a', 99, null, 'legacy-b'] as never);

      const result = await listSelfCustodialAccounts();

      expect(result.status).toBe(StorageReadStatus.Ok);
      if (result.status === StorageReadStatus.Ok) {
        expect(result.entries.map((e) => e.id)).toEqual(['legacy-a', 'legacy-b']);
      }
    });
  });

  describe('listSelfCustodialAccounts — read failure', () => {
    it('returns read-failed and reports to crashlytics when AsyncStorage rejects', async () => {
      // Transport-shaped message on purpose: alwaysRecord must keep storage
      // read failures recorded even when they look like connectivity blips.
      const storageError = new Error('AsyncStorage read timed out');
      mockGetItem.mockRejectedValueOnce(storageError);

      const result = await listSelfCustodialAccounts();

      expect(result).toEqual({
        status: StorageReadStatus.ReadFailed,
        error: storageError,
      });
      expect(mockRecordError).toHaveBeenCalledTimes(1);
      expect(mockRecordError.mock.calls[0][0]).toBe(storageError);
    });

    it('returns read-failed and reports to crashlytics when JSON.parse throws on the canonical key', async () => {
      mockGetItem.mockResolvedValueOnce('not-json');

      const result = await listSelfCustodialAccounts();

      expect(result.status).toBe(StorageReadStatus.ReadFailed);
      if (result.status === StorageReadStatus.ReadFailed) {
        expect(result.error).toBeInstanceOf(Error);
      }
      expect(mockRecordError).toHaveBeenCalledTimes(1);
    });

    it('wraps a non-Error rejection (string) into an Error and reports it', async () => {
      // eslint-disable-next-line prefer-promise-reject-errors
      mockGetItem.mockImplementationOnce(() => Promise.reject('boom'));

      const result = await listSelfCustodialAccounts();

      expect(result.status).toBe(StorageReadStatus.ReadFailed);
      if (result.status === StorageReadStatus.ReadFailed) {
        expect(result.error).toBeInstanceOf(Error);
        expect(result.error.message).toContain('boom');
      }
      expect(mockRecordError).toHaveBeenCalledTimes(1);
    });
  });

  describe('addSelfCustodialAccountId', () => {
    it('appends a new entry with null lightningAddress', async () => {
      setIndex([{ id: 'existing', lightningAddress: null }]);

      await addSelfCustodialAccountId('new-id');

      expect(mockSetItem).toHaveBeenCalledWith(
        ACCOUNT_INDEX_KEY,
        JSON.stringify([
          { id: 'existing', lightningAddress: null },
          { id: 'new-id', lightningAddress: null },
        ]),
      );
    });

    it('is a no-op when the id already exists', async () => {
      setIndex([{ id: 'dup', lightningAddress: null }]);

      await addSelfCustodialAccountId('dup');

      expect(mockSetItem).not.toHaveBeenCalled();
    });

    it('does NOT write (preserving the registry) when the underlying read fails', async () => {
      mockGetItem.mockRejectedValueOnce(new Error('AsyncStorage unavailable'));

      await addSelfCustodialAccountId('new-id');

      expect(mockSetItem).not.toHaveBeenCalled();
      expect(mockRecordError).toHaveBeenCalledTimes(1);
    });
  });

  describe('removeSelfCustodialAccountId', () => {
    it('filters out the matching id', async () => {
      setIndex([
        { id: 'a1', lightningAddress: null },
        { id: 'a2', lightningAddress: null },
      ]);

      await removeSelfCustodialAccountId('a1');

      expect(mockSetItem).toHaveBeenCalledWith(
        ACCOUNT_INDEX_KEY,
        JSON.stringify([{ id: 'a2', lightningAddress: null }]),
      );
    });

    it('is a no-op when the id is absent', async () => {
      setIndex([{ id: 'a1', lightningAddress: null }]);

      await removeSelfCustodialAccountId('missing');

      expect(mockSetItem).not.toHaveBeenCalled();
    });

    it('does NOT write (preserving the registry) when the underlying read fails', async () => {
      mockGetItem.mockRejectedValueOnce(new Error('AsyncStorage unavailable'));

      await removeSelfCustodialAccountId('a1');

      expect(mockSetItem).not.toHaveBeenCalled();
      expect(mockRecordError).toHaveBeenCalledTimes(1);
    });
  });

  describe('setSelfCustodialLightningAddress', () => {
    it('writes the lightning address for a known account', async () => {
      setIndex([{ id: 'a1', lightningAddress: null }]);

      await setSelfCustodialLightningAddress('a1', 'alice@blink.sv');

      expect(mockSetItem).toHaveBeenCalledWith(
        ACCOUNT_INDEX_KEY,
        JSON.stringify([{ id: 'a1', lightningAddress: 'alice@blink.sv' }]),
      );
    });

    it('is a no-op when the account is unknown', async () => {
      setIndex([{ id: 'a1', lightningAddress: null }]);

      await setSelfCustodialLightningAddress('missing', 'x@y');

      expect(mockSetItem).not.toHaveBeenCalled();
    });

    it('is a no-op when the address is unchanged', async () => {
      setIndex([{ id: 'a1', lightningAddress: 'alice@blink.sv' }]);

      await setSelfCustodialLightningAddress('a1', 'alice@blink.sv');

      expect(mockSetItem).not.toHaveBeenCalled();
    });

    it('clears the address by setting null', async () => {
      setIndex([{ id: 'a1', lightningAddress: 'alice@blink.sv' }]);

      await setSelfCustodialLightningAddress('a1', null);

      expect(mockSetItem).toHaveBeenCalledWith(
        ACCOUNT_INDEX_KEY,
        JSON.stringify([{ id: 'a1', lightningAddress: null }]),
      );
    });

    it('does NOT write (preserving the registry) when the underlying read fails', async () => {
      mockGetItem.mockRejectedValueOnce(new Error('AsyncStorage unavailable'));

      await setSelfCustodialLightningAddress('a1', 'alice@blink.sv');

      expect(mockSetItem).not.toHaveBeenCalled();
      expect(mockRecordError).toHaveBeenCalledTimes(1);
    });
  });

  describe('findSelfCustodialAccountByMnemonic', () => {
    const STORED = 'alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu';

    beforeEach(() => {
      setIndex([
        { id: 'a1', lightningAddress: null },
        { id: 'a2', lightningAddress: null },
      ]);
    });

    it('returns ok with the matching id on exact whitespace', async () => {
      mockGetMnemonicForAccount.mockImplementation((id: string) =>
        Promise.resolve(id === 'a2' ? STORED : 'other words'),
      );

      const result = await findSelfCustodialAccountByMnemonic(STORED);

      expect(result).toEqual({ status: StorageReadStatus.Ok, id: 'a2' });
    });

    it('matches on input with leading and trailing whitespace', async () => {
      mockGetMnemonicForAccount.mockImplementation((id: string) =>
        Promise.resolve(id === 'a2' ? STORED : 'other words'),
      );

      const result = await findSelfCustodialAccountByMnemonic(`  ${STORED}  `);

      expect(result).toEqual({ status: StorageReadStatus.Ok, id: 'a2' });
    });

    it('matches on input with collapsed-runs of internal whitespace (tabs, multi-space)', async () => {
      mockGetMnemonicForAccount.mockImplementation((id: string) =>
        Promise.resolve(id === 'a2' ? STORED : 'other words'),
      );

      const noisy = STORED.replace(/ /g, '  \t  ');
      const result = await findSelfCustodialAccountByMnemonic(noisy);

      expect(result).toEqual({ status: StorageReadStatus.Ok, id: 'a2' });
    });

    it('matches when the stored value itself has noisy whitespace (legacy data)', async () => {
      const storedNoisy = `\t\t${STORED.replace(/ /g, '    ')}\n`;
      mockGetMnemonicForAccount.mockImplementation((id: string) =>
        Promise.resolve(id === 'a2' ? storedNoisy : 'other words'),
      );

      const result = await findSelfCustodialAccountByMnemonic(STORED);

      expect(result).toEqual({ status: StorageReadStatus.Ok, id: 'a2' });
    });

    it('returns ok with id=null when no entry has the matching mnemonic', async () => {
      mockGetMnemonicForAccount.mockResolvedValue('totally different words');

      const result = await findSelfCustodialAccountByMnemonic(STORED);

      expect(result).toEqual({ status: StorageReadStatus.Ok, id: null });
    });

    it('returns ok with id=null when an entry has no stored mnemonic', async () => {
      mockGetMnemonicForAccount.mockResolvedValue(null);

      const result = await findSelfCustodialAccountByMnemonic(STORED);

      expect(result).toEqual({ status: StorageReadStatus.Ok, id: null });
    });

    it("returns read-failed when the underlying index read fails — never silently 'no match'", async () => {
      mockGetItem.mockRejectedValueOnce(new Error('AsyncStorage unavailable'));

      const result = await findSelfCustodialAccountByMnemonic(STORED);

      expect(result.status).toBe(StorageReadStatus.ReadFailed);
      if (result.status === StorageReadStatus.ReadFailed) {
        expect(result.error).toBeInstanceOf(Error);
        expect(result.error.message).toContain('AsyncStorage unavailable');
      }
      expect(mockRecordError).toHaveBeenCalledTimes(1);
      expect(mockGetMnemonicForAccount).not.toHaveBeenCalled();
    });
  });

  /**
   * The one reading two callers with opposite biases share. Keeping "could not tell" as its
   * own answer is what lets the logout treat it as a wallet still being there while a
   * sessionless cold start treats it as none, without either inheriting the other's bias.
   */
  describe('readStoredWalletPresence', () => {
    it('reports a wallet present when the index names one', async () => {
      setIndex([{ id: 'wallet-1', lightningAddress: null }]);

      expect(await readStoredWalletPresence()).toBe(StoredWalletPresence.Present);
    });

    it('reports absent for an index that is readable and empty', async () => {
      setIndex([]);

      expect(await readStoredWalletPresence()).toBe(StoredWalletPresence.Absent);
    });

    it('reports absent when the device has no index at all', async () => {
      mockGetItem.mockResolvedValue(null);

      expect(await readStoredWalletPresence()).toBe(StoredWalletPresence.Absent);
    });

    /** Never folded into absent: that is the guess that would let a logout drop the lock
     *  over whatever the index failed to name. */
    it('reports unknown when the index cannot be read', async () => {
      mockGetItem.mockRejectedValue(new Error('AsyncStorage unavailable'));

      expect(await readStoredWalletPresence()).toBe(StoredWalletPresence.Unknown);
    });

    it('counts a wallet the legacy id list still holds', async () => {
      setLegacyOnly(['legacy-wallet-1']);

      expect(await readStoredWalletPresence()).toBe(StoredWalletPresence.Present);
    });
  });
});

describe('self-custodial account-index edge shapes', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSetItem.mockResolvedValue(undefined);
    mockGetItem.mockResolvedValue(null);
  });

  it('drops entries whose lightningAddress is neither a string nor null', async () => {
    mockGetItem.mockImplementation((key: string) =>
      Promise.resolve(
        key === ACCOUNT_INDEX_KEY
          ? JSON.stringify([
              { id: 'ok', lightningAddress: 'bob@blink.sv' },
              { id: 'num', lightningAddress: 42 },
              { id: 'missing' },
              null,
              'a1',
            ])
          : null,
      ),
    );

    const result = await listSelfCustodialAccounts();

    expect(result).toEqual({
      status: StorageReadStatus.Ok,
      entries: [{ id: 'ok', lightningAddress: 'bob@blink.sv' }],
    });
  });

  it('returns no entries when the canonical index is not an array', async () => {
    mockGetItem.mockImplementation((key: string) =>
      Promise.resolve(key === ACCOUNT_INDEX_KEY ? JSON.stringify({ id: 'a1' }) : null),
    );

    const result = await listSelfCustodialAccounts();

    expect(result).toEqual({ status: StorageReadStatus.Ok, entries: [] });
  });

  it('returns no entries and skips migration when the legacy list is not an array', async () => {
    mockGetItem.mockImplementation((key: string) =>
      Promise.resolve(key === LEGACY_ID_LIST_KEY ? JSON.stringify({ ids: ['a1'] }) : null),
    );

    const result = await listSelfCustodialAccounts();

    expect(result).toEqual({ status: StorageReadStatus.Ok, entries: [] });
    expect(mockSetItem).not.toHaveBeenCalled();
  });

  it('migrates only the string ids from the legacy list', async () => {
    mockGetItem.mockImplementation((key: string) =>
      Promise.resolve(key === LEGACY_ID_LIST_KEY ? JSON.stringify(['a1', 7, null]) : null),
    );

    const result = await listSelfCustodialAccounts();

    expect(result).toEqual({
      status: StorageReadStatus.Ok,
      entries: [{ id: 'a1', lightningAddress: null }],
    });
    expect(mockSetItem).toHaveBeenCalledWith(
      ACCOUNT_INDEX_KEY,
      JSON.stringify([{ id: 'a1', lightningAddress: null }]),
    );
  });

  it('wraps a non-Error read failure and records it', async () => {
    mockGetItem.mockRejectedValue('disk gone');

    const result = await listSelfCustodialAccounts();

    expect(result.status).toBe(StorageReadStatus.ReadFailed);
    if (result.status !== StorageReadStatus.ReadFailed) throw new Error('expected failure');
    expect(result.error).toBeInstanceOf(Error);
    expect(result.error.message).toBe('Account index read failed: disk gone');
    expect(mockRecordError).toHaveBeenCalledWith(result.error);
  });

  it('returns no entries and writes nothing when neither the index nor the legacy list exists', async () => {
    const result = await listSelfCustodialAccounts();

    expect(result).toEqual({ status: StorageReadStatus.Ok, entries: [] });
    expect(mockGetItem).toHaveBeenCalledWith(ACCOUNT_INDEX_KEY);
    expect(mockGetItem).toHaveBeenCalledWith(LEGACY_ID_LIST_KEY);
    expect(mockSetItem).not.toHaveBeenCalled();
  });
});

describe('getSelfCustodialLightningAddress', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns the address recorded for the account', async () => {
    setIndex([
      { id: 'a1', lightningAddress: null },
      { id: 'a2', lightningAddress: 'alice@blink.sv' },
    ]);

    await expect(getSelfCustodialLightningAddress('a2')).resolves.toBe('alice@blink.sv');
  });

  it('returns null for an account with no address recorded', async () => {
    setIndex([{ id: 'a1', lightningAddress: null }]);

    await expect(getSelfCustodialLightningAddress('a1')).resolves.toBeNull();
  });

  it('returns null for an account the index does not hold', async () => {
    setIndex([{ id: 'a1', lightningAddress: 'alice@blink.sv' }]);

    await expect(getSelfCustodialLightningAddress('missing')).resolves.toBeNull();
  });

  it('returns null when the index cannot be read', async () => {
    mockGetItem.mockRejectedValueOnce(new Error('disk'));

    await expect(getSelfCustodialLightningAddress('a1')).resolves.toBeNull();
  });
});
