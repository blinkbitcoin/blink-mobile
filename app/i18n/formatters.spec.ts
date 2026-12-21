import { initFormatters } from '@app/i18n/formatters';

describe('initFormatters', () => {
  const { sats } = initFormatters('en');

  it('formats a missing or zero amount as 0 sats', () => {
    expect(sats(undefined)).toBe('0 sats');
    expect(sats(null)).toBe('0 sats');
    expect(sats(0)).toBe('0 sats');
    expect(sats('')).toBe('0 sats');
  });

  it('formats a value that is not a number as 0 sats', () => {
    expect(sats('abc')).toBe('0 sats');
  });

  it('uses the singular for exactly one sat', () => {
    expect(sats(1)).toBe('1 sat');
    expect(sats('1')).toBe('1 sat');
  });

  it('uses the plural for any other amount, numeric strings included', () => {
    expect(sats(2)).toBe('2 sats');
    expect(sats('2100')).toBe('2100 sats');
    expect(sats(-5)).toBe('-5 sats');
    expect(sats(1.5)).toBe('1.5 sats');
  });

  it('returns the same formatter set whatever the locale', () => {
    expect(initFormatters('es').sats(3)).toBe('3 sats');
  });
});
