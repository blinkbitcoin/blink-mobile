import {
  generateFutureLocalTime,
  getDefaultMemo,
  getPaymentRequestFullUri,
  prToDateString,
  secondsToH,
  secondsToHMS,
  truncateMiddle,
} from '@app/screens/receive-bitcoin-screen/payment/helpers';
import { Invoice } from '@app/screens/receive-bitcoin-screen/payment/index.types';
import { satsToBtc as satsToBTC } from '@app/utils/bitcoin-uri';

describe('getInvoiceFullUri', () => {
  it('returns a prefixed bitcoin uri', () => {
    const uri = getPaymentRequestFullUri({
      input: 'btc1234567890address',
      type: Invoice.OnChain,
    });

    expect(uri).toBe('bitcoin:btc1234567890address');
  });

  it('returns a non-prefixed bitcoin uri', () => {
    const uri = getPaymentRequestFullUri({
      input: 'btc1234567890address',
      type: Invoice.OnChain,
      prefix: false,
    });

    expect(uri).toBe('btc1234567890address');
  });

  it('contains amount in the uri', () => {
    const uri = getPaymentRequestFullUri({
      input: 'btc1234567890address',
      type: Invoice.OnChain,
      amount: 100,
    });

    expect(uri).toBe(`bitcoin:btc1234567890address?amount=${100 / 10 ** 8}`);
  });

  it('contains memo in the uri', () => {
    const uri = getPaymentRequestFullUri({
      input: 'btc1234567890address',
      type: Invoice.OnChain,
      memo: 'will not forget',
    });

    expect(uri).toBe(`bitcoin:btc1234567890address?message=will%20not%20forget`);
  });

  it('contains memo and amount in the uri', () => {
    const uri = getPaymentRequestFullUri({
      input: 'btc1234567890address',
      type: Invoice.OnChain,
      amount: 100,
      memo: 'will not forget',
    });

    expect(uri).toBe(
      `bitcoin:btc1234567890address?amount=${100 / 10 ** 8}&message=will%20not%20forget`,
    );
  });

  it('returns a non-prefixed lightning uri', () => {
    const uri = getPaymentRequestFullUri({
      input: 'lnurl12567890',
      type: Invoice.Lightning,
    });

    expect(uri).toBe('lnurl12567890');
  });

  it('returns return an uppercase string', () => {
    const uri = getPaymentRequestFullUri({
      input: 'lnurl12567890',
      uppercase: true,
      type: Invoice.Lightning,
    });

    expect(uri).toMatch(/^[^a-z]*$/g);
    expect(uri).toBe('LNURL12567890');
  });

  it('returns a paycode as is, or uppercased when asked', () => {
    expect(getPaymentRequestFullUri({ input: 'lnurl1paycode', type: Invoice.PayCode })).toBe(
      'lnurl1paycode',
    );
    expect(
      getPaymentRequestFullUri({
        input: 'lnurl1paycode',
        type: Invoice.PayCode,
        uppercase: true,
      }),
    ).toBe('LNURL1PAYCODE');
  });

  it('treats an input with no type as an onchain address', () => {
    expect(getPaymentRequestFullUri({ input: 'bc1qdefault' })).toBe('bitcoin:bc1qdefault');
  });

  it('uppercases the address of an onchain uri but keeps the scheme lowercase', () => {
    expect(
      getPaymentRequestFullUri({
        input: 'bc1qupper',
        type: Invoice.OnChain,
        uppercase: true,
      }),
    ).toBe('bitcoin:BC1QUPPER');
  });
});

describe('getDefaultMemo', () => {
  it('names the bank in the memo', () => {
    expect(getDefaultMemo('Blink')).toBe('Pay to Blink Wallet user');
  });
});

describe('secondsToH', () => {
  it('returns whole hours with an h suffix', () => {
    expect(secondsToH(3600)).toBe('1h');
    expect(secondsToH(86399)).toBe('23h');
  });

  it('returns an empty string below one hour', () => {
    expect(secondsToH(3599)).toBe('');
    expect(secondsToH(0)).toBe('');
  });
});

describe('secondsToHMS', () => {
  it('formats hours, minutes and seconds together', () => {
    expect(secondsToHMS(3661)).toBe('1h1m1s');
  });

  it('leaves out the parts that are zero', () => {
    expect(secondsToHMS(3600)).toBe('1h');
    expect(secondsToHMS(120)).toBe('2m');
    expect(secondsToHMS(45)).toBe('45s');
    expect(secondsToHMS(7205)).toBe('2h5s');
  });

  it('returns an empty string for zero seconds', () => {
    expect(secondsToHMS(0)).toBe('');
  });
});

describe('generateFutureLocalTime', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  const at = (hours: number, minutes: number) => {
    jest.useFakeTimers({ now: new Date(2026, 0, 15, hours, minutes, 0) });
  };

  it('formats a morning time with AM', () => {
    at(9, 5);
    expect(generateFutureLocalTime(60)).toBe('9:06AM');
  });

  it('formats an afternoon time in 12 hour format with PM', () => {
    at(13, 0);
    expect(generateFutureLocalTime(30 * 60)).toBe('1:30PM');
  });

  it('shows noon as 12 PM', () => {
    at(11, 59);
    expect(generateFutureLocalTime(60)).toBe('12:00PM');
  });

  it('shows midnight as 12 AM, rolling over to the next day', () => {
    at(23, 30);
    expect(generateFutureLocalTime(60 * 60)).toBe('12:30AM');
  });
});

describe('prToDateString', () => {
  const btcAmountInvoice =
    'lnbc23690n1p3l2qugpp5jeflfqjpxhe0hg3tzttc325j5l6czs9vq9zqx5edpt0yf7k6cypsdqqcqzpuxqyz5vqsp5lteanmnwddszwut839etrgjenfr3dv5tnvz2d2ww2mvggq7zn46q9qyyssqzcz0rvt7r30q7jul79xqqwpr4k2e8mgd23fkjm422sdgpndwql93d4wh3lap9yfwahue9n7ju80ynkqly0lrqqd2978dr8srkrlrjvcq2v5s6k';

  it('returns the expiry date of a decodable invoice', () => {
    expect(prToDateString(btcAmountInvoice, 'mainnet')).toBe('2023-02-22T17:46:48.000Z');
  });

  it('logs the error and returns undefined for an invoice it cannot decode', () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});

    expect(prToDateString('not-an-invoice', 'mainnet')).toBeUndefined();
    expect(consoleError).toHaveBeenCalledTimes(1);
    expect(consoleError.mock.calls[0][0]).toBeInstanceOf(Error);

    consoleError.mockRestore();
  });
});

describe('satsToBTC', () => {
  it('returns the correct BTC number', () => {
    expect(satsToBTC(1000)).toBe(0.00001);
    expect(satsToBTC(0)).toBe(0);
    expect(satsToBTC(-1000)).toBe(-0.00001);
  });
});

describe('truncateMiddle', () => {
  it('returns the original text when shorter than startChars + endChars', () => {
    expect(truncateMiddle('short')).toBe('short');
    expect(truncateMiddle('exactly20chars12345')).toBe('exactly20chars12345');
  });

  it('truncates long text with default params', () => {
    const long = 'abcdefghij0000000000klmnopqrst';
    const result = truncateMiddle(long);

    expect(result).toBe('abcdefghij...klmnopqrst');
    expect(result.startsWith('abcdefghij')).toBe(true);
    expect(result.endsWith('klmnopqrst')).toBe(true);
    expect(result).toContain('...');
  });

  it('uses custom startChars and endChars', () => {
    const result = truncateMiddle('abcdefghijklmnopqrstuvwxyz', {
      startChars: 5,
      endChars: 5,
    });

    expect(result).toBe('abcde...vwxyz');
  });

  it('uses custom separator', () => {
    const result = truncateMiddle('abcdefghijklmnopqrstuvwxyz', {
      startChars: 5,
      endChars: 5,
      separator: '—',
    });

    expect(result).toBe('abcde—vwxyz');
  });

  it('returns original when length equals startChars + endChars', () => {
    expect(truncateMiddle('abcdefghij', { startChars: 5, endChars: 5 })).toBe('abcdefghij');
  });

  it('handles empty string', () => {
    expect(truncateMiddle('')).toBe('');
  });

  it('handles falsy inputs', () => {
    expect(truncateMiddle(undefined as unknown as string)).toBe('');
    expect(truncateMiddle(null as unknown as string)).toBe('');
  });
});
