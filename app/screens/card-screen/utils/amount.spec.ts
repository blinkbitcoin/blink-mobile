import { createCurrencyFormatters } from '@app/screens/card-screen/utils/amount';

describe('createCurrencyFormatters', () => {
  const { formatAmount } = createCurrencyFormatters('$');

  it('formats an amount with the symbol and thousands separators', () => {
    expect(formatAmount('1055')).toBe('$1,055');
    expect(formatAmount('1234567')).toBe('$1,234,567');
  });

  it('keeps up to two fraction digits', () => {
    expect(formatAmount('1234.5')).toBe('$1,234.5');
    expect(formatAmount('0.12')).toBe('$0.12');
  });

  it('reads a comma decimal the way it is saved', () => {
    expect(formatAmount('350,50')).toBe('$350.5');
  });

  it('formats zero', () => {
    expect(formatAmount('0')).toBe('$0');
  });

  it('shows text that is no amount as zero', () => {
    expect(formatAmount('abc')).toBe('$0');
    expect(formatAmount('0.1234')).toBe('$0');
    expect(formatAmount('-50')).toBe('$0');
  });

  it('treats an empty amount as zero', () => {
    expect(formatAmount('')).toBe('$0');
  });

  it('uses the given currency symbol', () => {
    expect(createCurrencyFormatters('€').formatAmount('1500')).toBe('€1,500');
  });
});
