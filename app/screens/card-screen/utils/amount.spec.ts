import { createCurrencyFormatters } from '@app/screens/card-screen/utils/amount';

describe('createCurrencyFormatters', () => {
  const { formatAmount } = createCurrencyFormatters('$');

  it('prefixes the symbol and groups thousands with commas', () => {
    expect(formatAmount('1234567')).toBe('$1,234,567');
  });

  it('keeps up to three fraction digits', () => {
    expect(formatAmount('1234.5')).toBe('$1,234.5');
    expect(formatAmount('0.1234')).toBe('$0.123');
  });

  it('formats zero', () => {
    expect(formatAmount('0')).toBe('$0');
  });

  it('formats negative amounts with the sign after the symbol', () => {
    expect(formatAmount('-50')).toBe('$-50');
  });

  it('treats a non-numeric amount as zero', () => {
    expect(formatAmount('abc')).toBe('$0');
  });

  it('treats an empty amount as zero', () => {
    expect(formatAmount('')).toBe('$0');
  });

  it('uses the given currency symbol', () => {
    expect(createCurrencyFormatters('€').formatAmount('1500')).toBe('€1,500');
  });
});
