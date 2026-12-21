import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import {
  formatTimeToMempool,
  timeToMempool,
} from '@app/screens/transaction-detail-screen/format-time';

loadLocale('en');
const LL = i18nObject('en');

describe('formatTimeToMempool', () => {
  it('speaks in whole minutes once a minute or more remains, dropping the seconds', () => {
    expect(formatTimeToMempool(5 * 60_000 + 59_000, LL, 'en')).toBe('in 5 minutes');
    expect(formatTimeToMempool(60_000, LL, 'en')).toBe('in 1 minute');
  });

  it('speaks in seconds when under a minute remains', () => {
    expect(formatTimeToMempool(45_500, LL, 'en')).toBe('in 45 seconds');
    expect(formatTimeToMempool(1_000, LL, 'en')).toBe('in 1 second');
  });

  it('says momentarily when less than a second remains', () => {
    expect(formatTimeToMempool(999, LL, 'en')).toBe('momentarily');
    expect(formatTimeToMempool(0, LL, 'en')).toBe('momentarily');
  });

  it("formats in the user's locale", () => {
    expect(formatTimeToMempool(2 * 60_000, LL, 'es')).toBe('dentro de 2 minutos');
  });
});

describe('timeToMempool', () => {
  const NOW_MS = 1_721_800_000_000;

  beforeEach(() => {
    jest.useFakeTimers({ now: NOW_MS });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('returns the milliseconds from now until an arrival given in unix seconds', () => {
    expect(timeToMempool(NOW_MS / 1000 + 90)).toBe(90_000);
  });

  it('never goes below zero once the arrival has passed', () => {
    expect(timeToMempool(NOW_MS / 1000 - 90)).toBe(0);
  });
});
