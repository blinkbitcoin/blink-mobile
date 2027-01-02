import { formatDateForTransaction, TransactionDate } from '@app/components/transaction-date';
import { TxStatus } from '@app/graphql/generated';
import TypesafeI18n from '@app/i18n/i18n-react';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import * as dateUtils from '@app/utils/date';
import { render } from '@testing-library/react-native';

jest.mock('@app/utils/date', () => ({
  ...jest.requireActual('@app/utils/date'),
  isToday: jest.fn(),
  isYesterday: jest.fn(),
}));

const mockedIsToday = dateUtils.isToday as jest.Mock;
const mockedIsYesterday = dateUtils.isYesterday as jest.Mock;

describe('formatDateForTransaction', () => {
  beforeEach(() => {
    mockedIsToday.mockReset();
    mockedIsYesterday.mockReset();
  });

  it('should return short date format for older transactions', () => {
    mockedIsToday.mockReturnValue(false);
    mockedIsYesterday.mockReturnValue(false);

    const createdAt = 1620849600;
    const timezone = 'America/El_Salvador';
    const locale = 'en';

    expect(formatDateForTransaction({ createdAt, locale, timezone, includeTime: false })).toEqual(
      '2021-05-12',
    );
  });

  it('should return short date format regardless of language', () => {
    mockedIsToday.mockReturnValue(false);
    mockedIsYesterday.mockReturnValue(false);

    const createdAt = 1620849600;
    const locale = 'es';
    const timezone = 'America/El_Salvador';

    expect(formatDateForTransaction({ createdAt, locale, timezone, includeTime: false })).toEqual(
      '2021-05-12',
    );
  });

  it('if tx is from 2h ago and is today, use relative time instead', () => {
    mockedIsToday.mockReturnValue(true);
    mockedIsYesterday.mockReturnValue(false);

    const createdAt = 1620849600;
    const now = (1620849600 + 60 * 60 * 2) * 1000;
    const locale = 'es';

    expect(formatDateForTransaction({ createdAt, locale, includeTime: false, now })).toEqual(
      'hace 2 horas',
    );
  });

  it('if tx is from 5 seconds ago and is today, use relative time instead', () => {
    mockedIsToday.mockReturnValue(true);
    mockedIsYesterday.mockReturnValue(false);

    const createdAt = 1620849600;
    const now = (1620849600 + 5) * 1000;
    const locale = 'en';

    expect(formatDateForTransaction({ createdAt, locale, includeTime: false, now })).toEqual(
      '5 seconds ago',
    );
  });

  it('if tx is from yesterday, use hours instead of day', () => {
    mockedIsToday.mockReturnValue(false);
    mockedIsYesterday.mockReturnValue(true);

    const createdAt = 1620849600;
    const now = (1620849600 + 60 * 60 * 26) * 1000;
    const locale = 'en';

    expect(formatDateForTransaction({ createdAt, locale, includeTime: false, now })).toEqual(
      '26 hours ago',
    );
  });

  it('if tx is from yesterday and under a minute, use seconds', () => {
    mockedIsToday.mockReturnValue(false);
    mockedIsYesterday.mockReturnValue(true);

    const createdAt = 1620849600;
    const now = (1620849600 + 30) * 1000;
    const locale = 'en';

    expect(formatDateForTransaction({ createdAt, locale, includeTime: false, now })).toEqual(
      '30 seconds ago',
    );
  });

  it('if tx is from yesterday and under an hour, use minutes', () => {
    mockedIsToday.mockReturnValue(false);
    mockedIsYesterday.mockReturnValue(true);

    const createdAt = 1620849600;
    const now = (1620849600 + 60 * 25) * 1000;
    const locale = 'en';

    expect(formatDateForTransaction({ createdAt, locale, includeTime: false, now })).toEqual(
      '25 minutes ago',
    );
  });

  it('never reports a time in the future when the clock is behind the tx', () => {
    mockedIsToday.mockReturnValue(true);
    mockedIsYesterday.mockReturnValue(false);

    const createdAt = 1620849600;
    const now = (1620849600 - 120) * 1000;

    expect(formatDateForTransaction({ createdAt, locale: 'en', includeTime: false, now })).toEqual(
      'now',
    );
  });

  it('measures relative time against the current clock when now is not given', () => {
    jest.useFakeTimers({ now: (1620849600 + 60 * 3) * 1000 });
    mockedIsToday.mockReturnValue(true);
    mockedIsYesterday.mockReturnValue(false);

    try {
      expect(
        formatDateForTransaction({
          createdAt: 1620849600,
          locale: 'en',
          includeTime: false,
        }),
      ).toEqual('3 minutes ago');
    } finally {
      jest.useRealTimers();
    }
  });

  it('with includeTime, formats the full date and time in the given timezone', () => {
    mockedIsToday.mockReturnValue(true);
    mockedIsYesterday.mockReturnValue(false);

    expect(
      formatDateForTransaction({
        createdAt: 1620849600,
        locale: 'en',
        timezone: 'America/El_Salvador',
        includeTime: true,
      }),
    ).toMatch(/^Wednesday, May 12, 2021 at 2:00:00\sPM$/);
    // includeTime skips the relative format, so today/yesterday are never asked
    expect(mockedIsToday).not.toHaveBeenCalled();
  });

  it('with includeTime, formats in the full date and time in the given locale', () => {
    expect(
      formatDateForTransaction({
        createdAt: 1620849600,
        locale: 'es',
        timezone: 'UTC',
        includeTime: true,
      }),
    ).toEqual('miércoles, 12 de mayo de 2021, 20:00:00');
  });

  it('with includeTime and no timezone, formats in the device timezone', () => {
    // 12:00 UTC stays on 12 May in every timezone from UTC-11 to UTC+11
    const createdAt = Date.UTC(2021, 4, 12, 12) / 1000;

    expect(formatDateForTransaction({ createdAt, locale: 'en', includeTime: true })).toMatch(
      /^Wednesday, May 12, 2021 at \d{1,2}:00:00\s[AP]M$/,
    );
  });
});

describe('TransactionDate', () => {
  beforeAll(() => loadLocale('en'));

  beforeEach(() => {
    mockedIsToday.mockReset();
    mockedIsYesterday.mockReset();
  });

  const renderDate = async (status: TxStatus, includeTime = false) =>
    render(
      <TypesafeI18n locale="en">
        <TransactionDate createdAt={1620849600} status={status} includeTime={includeTime} />
      </TypesafeI18n>,
    );

  it('shows PENDING instead of a date for a pending transaction', async () => {
    const { getByText, queryByText } = await renderDate(TxStatus.Pending);

    expect(getByText('PENDING')).toBeTruthy();
    expect(queryByText(/2021/)).toBeNull();
  });

  it('shows the short date of a settled transaction from an earlier day', async () => {
    mockedIsToday.mockReturnValue(false);
    mockedIsYesterday.mockReturnValue(false);

    // 20:00 UTC; the device timezone decides whether that is 12 or 13 May
    expect((await renderDate(TxStatus.Success)).getByText(/^2021-05-1[23]$/)).toBeTruthy();
  });

  it('shows how long ago a settled transaction from today happened, in the app locale', async () => {
    jest.useFakeTimers({ now: (1620849600 + 60 * 60 * 2) * 1000 });
    mockedIsToday.mockReturnValue(true);
    mockedIsYesterday.mockReturnValue(false);

    try {
      expect((await renderDate(TxStatus.Success)).getByText('2 hours ago')).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });

  it('shows the full date and time when asked to include the time', async () => {
    expect(
      (await renderDate(TxStatus.Failure, true)).getByText(/^Wednesday, May 1[23], 2021 at /),
    ).toBeTruthy();
  });
});
