import {
  hasSeenTransactionNoteToSelfNotice,
  markTransactionNoteToSelfNoticeSeen,
  removeTransactionNoteToSelfNoticeSeen,
} from '@app/self-custodial/storage/transaction-note-to-self-notice';

const files = new Map<string, string>();
let readFails = false;
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: async (key: string) => {
      if (readFails) throw new Error('storage unavailable');
      return files.get(key) ?? null;
    },
    setItem: async (key: string, value: string) => {
      files.set(key, value);
    },
    removeItem: async (key: string) => {
      files.delete(key);
    },
  },
}));

describe('transaction note to self notice flag', () => {
  beforeEach(async () => {
    files.clear();
    readFails = false;
  });

  it('is unseen on a fresh install, and seen once marked', async () => {
    expect(await hasSeenTransactionNoteToSelfNotice('account-1')).toBe(false);

    await markTransactionNoteToSelfNoticeSeen('account-1');

    expect(await hasSeenTransactionNoteToSelfNotice('account-1')).toBe(true);
  });

  it('is kept per account', async () => {
    await markTransactionNoteToSelfNoticeSeen('account-1');

    expect(await hasSeenTransactionNoteToSelfNotice('account-2')).toBe(false);
  });

  it("is unseen again once the account's flag is removed", async () => {
    await markTransactionNoteToSelfNoticeSeen('account-1');
    await markTransactionNoteToSelfNoticeSeen('account-2');

    await removeTransactionNoteToSelfNoticeSeen('account-1');

    expect(await hasSeenTransactionNoteToSelfNotice('account-1')).toBe(false);
    expect(await hasSeenTransactionNoteToSelfNotice('account-2')).toBe(true);
  });

  it("answers seen when storage can't be read, so it never nags", async () => {
    readFails = true;

    expect(await hasSeenTransactionNoteToSelfNotice('account-1')).toBe(true);
  });
});
