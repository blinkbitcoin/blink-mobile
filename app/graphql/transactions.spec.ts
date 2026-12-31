import { type TransactionFragment, TxDirection, TxStatus } from '@app/graphql/generated';
import { formatDateByMonthYear, groupTransactionsByDate } from '@app/graphql/transactions';
import type { TranslationFunctions } from '@app/i18n/i18n-types';

const LL = {
  common: { today: () => 'Today', yesterday: () => 'Yesterday' },
} as unknown as TranslationFunctions;

/** Noon, so neither "today" nor "yesterday" sits near a day boundary. */
const NOW = new Date(2024, 4, 15, 12, 0, 0);
const seconds = (date: Date) => Math.floor(date.getTime() / 1000);

const TODAY = seconds(new Date(2024, 4, 15, 9, 0, 0));
const YESTERDAY = seconds(new Date(2024, 4, 14, 9, 0, 0));
const EARLIER_THIS_MONTH = seconds(new Date(2024, 4, 2, 9, 0, 0));
const LAST_MONTH = seconds(new Date(2024, 3, 20, 9, 0, 0));

const tx = (
  id: string,
  createdAt: number,
  {
    status = TxStatus.Success,
    direction = TxDirection.Receive,
  }: { status?: TxStatus; direction?: TxDirection } = {},
): TransactionFragment => ({ id, createdAt, status, direction }) as TransactionFragment;

const idsBySection = (sections: ReturnType<typeof groupTransactionsByDate>) =>
  sections.map(({ title, data }) => ({ title, ids: data.map(({ id }) => id) }));

beforeEach(() => {
  jest.useFakeTimers({ now: NOW });
});

afterEach(() => {
  jest.useRealTimers();
});

describe('formatDateByMonthYear', () => {
  it('formats a unix timestamp in seconds as month and year', () => {
    expect(formatDateByMonthYear('en-US', LAST_MONTH)).toBe('April 2024');
  });

  it('formats a Date as month and year', () => {
    expect(formatDateByMonthYear('en-US', new Date(2023, 10, 5))).toBe('November 2023');
  });

  it('follows the given locale', () => {
    expect(formatDateByMonthYear('es', LAST_MONTH)).toBe('abril de 2024');
  });
});

describe('groupTransactionsByDate', () => {
  it('returns no sections when there are no transactions', () => {
    expect(groupTransactionsByDate({ txs: [], LL, locale: 'en-US' })).toEqual([]);
  });

  it('groups settled transactions under today, yesterday, then month and year', () => {
    const sections = groupTransactionsByDate({
      txs: [
        tx('a', TODAY),
        tx('b', YESTERDAY),
        tx('c', EARLIER_THIS_MONTH),
        tx('d', LAST_MONTH),
        tx('e', TODAY),
      ],
      LL,
      locale: 'en-US',
    });

    expect(idsBySection(sections)).toEqual([
      { title: 'Today', ids: ['a', 'e'] },
      { title: 'Yesterday', ids: ['b'] },
      { title: 'May 2024', ids: ['c'] },
      { title: 'April 2024', ids: ['d'] },
    ]);
  });

  it('keeps the section objects pointing at the original transactions', () => {
    const original = tx('a', TODAY);
    const [section] = groupTransactionsByDate({ txs: [original], LL, locale: 'en-US' });
    expect(section.data[0]).toBe(original);
  });

  it('drops pending incoming transactions from txs but keeps pending outgoing ones', () => {
    const sections = groupTransactionsByDate({
      txs: [
        tx('pending-in', LAST_MONTH, { status: TxStatus.Pending }),
        tx('pending-out', LAST_MONTH, {
          status: TxStatus.Pending,
          direction: TxDirection.Send,
        }),
        tx('failed-in', LAST_MONTH, { status: TxStatus.Failure }),
      ],
      LL,
      locale: 'en-US',
    });

    expect(idsBySection(sections)).toEqual([
      { title: 'April 2024', ids: ['pending-out', 'failed-in'] },
    ]);
  });

  it('puts every pending incoming transaction under today, ahead of settled ones, whatever its date', () => {
    const sections = groupTransactionsByDate({
      pendingIncomingTxs: [
        tx('p1', LAST_MONTH, { status: TxStatus.Pending }),
        tx('p2', YESTERDAY, { status: TxStatus.Pending }),
      ],
      txs: [tx('s1', YESTERDAY), tx('s2', TODAY)],
      LL,
      locale: 'en-US',
    });

    expect(idsBySection(sections)).toEqual([
      { title: 'Today', ids: ['p1', 'p2', 's2'] },
      { title: 'Yesterday', ids: ['s1'] },
    ]);
  });

  it('titles older sections in the given locale', () => {
    const sections = groupTransactionsByDate({
      txs: [tx('a', LAST_MONTH)],
      LL,
      locale: 'es',
    });
    expect(sections[0].title).toBe('abril de 2024');
  });
});

describe('groupTransactionsByDate keys', () => {
  const today = tx('today', TODAY);
  const older = tx('older', LAST_MONTH, { direction: TxDirection.Send });

  it('keys each date group by its title', () => {
    const sections = groupTransactionsByDate({ txs: [today, older], LL, locale: 'en-US' });

    expect(sections.map((section) => section.key)).toEqual(
      sections.map((section) => section.title),
    );
  });

  // SectionList keys a row by its group's key; an index key would change for every row
  // below a group that a filter empties, and remount them all.
  it("keeps a group's key when a filter empties the groups above it", () => {
    const before = groupTransactionsByDate({ txs: [today, older], LL, locale: 'en-US' });
    const after = groupTransactionsByDate({ txs: [older], LL, locale: 'en-US' });

    expect(after[0].key).toBe(before[1].key);
  });
});
