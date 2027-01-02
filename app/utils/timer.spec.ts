import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import {
  formatTimeToMempool,
  timeToMempool,
} from '@app/screens/transaction-detail-screen/format-time';

import { parseTimer } from '@app/utils/timer';

describe('parseTimer', () => {
  it('parse time when is more than 1 minute', () => {
    const outputTime = parseTimer(65);
    expect(outputTime).toStrictEqual('01:05');
  });

  it('parse time when is less than 1 minute', () => {
    const outputTime = parseTimer(40);
    expect(outputTime).toStrictEqual('00:40');
  });

  it('parse time when is less than 10 second', () => {
    const outputTime = parseTimer(8);
    expect(outputTime).toStrictEqual('00:08');
  });

  it('parse time when is negative', () => {
    const outputTime = parseTimer(-5);
    expect(outputTime).toStrictEqual('00:00');
  });

  it('returns 00:00 for zero seconds', () => {
    expect(parseTimer(0)).toStrictEqual('00:00');
  });

  it('returns 00:00 when seconds is NaN', () => {
    expect(parseTimer(NaN)).toStrictEqual('00:00');
  });

  it('pads seconds to 00 on a whole minute', () => {
    expect(parseTimer(120)).toStrictEqual('02:00');
  });

  it('keeps counting minutes past an hour instead of rolling over', () => {
    expect(parseTimer(3725)).toStrictEqual('62:05');
  });

  it('drops the fractional part of seconds', () => {
    expect(parseTimer(61.9)).toStrictEqual('01:01');
  });
});

describe('formatTimeToMempool', () => {
  jest.useFakeTimers();
  jest.setSystemTime(1701819669000);

  loadLocale('en');
  const LL = i18nObject('en');

  it('format time when is more than 5 minutes', () => {
    const outputTime = formatTimeToMempool(timeToMempool(1701819969), LL, 'en');
    expect(outputTime).toStrictEqual('in 5 minutes');
  });

  it('format time when is more than 1 minute', () => {
    const outputTime = formatTimeToMempool(timeToMempool(1701819734), LL, 'en');
    expect(outputTime).toStrictEqual('in 1 minute');
  });

  it('format time when is less than 1 minute', () => {
    const outputTime = formatTimeToMempool(timeToMempool(1701819709), LL, 'en');
    expect(outputTime).toStrictEqual('in 40 seconds');
  });

  it('format time when is less than 10 second', () => {
    const outputTime = formatTimeToMempool(timeToMempool(1701819678), LL, 'en');
    expect(outputTime).toStrictEqual('in 9 seconds');
  });

  it('format time when is negative', () => {
    const outputTime = formatTimeToMempool(timeToMempool(1701819669), LL, 'en');
    expect(outputTime).toStrictEqual(LL.TransactionDetailScreen.momentarily());
  });
});
