jest.mock('react-native-quick-crypto', () => {
  const crypto = jest.requireActual('crypto') as typeof import('crypto');

  return {
    __esModule: true,
    default: { randomBytes: jest.fn(crypto.randomBytes) },
  };
});

import { EFF_LARGE_WORDLIST } from '@app/self-custodial/backup-password/eff-large-wordlist';
import { generateBackupPassword, randomIndex } from '@app/self-custodial/backup-password/generate';
import Crypto from 'react-native-quick-crypto';

const mockRandomBytes = Crypto.randomBytes as unknown as jest.Mock;

const uint32 = (value: number): Buffer => {
  const bytes = Buffer.alloc(4);
  bytes.writeUInt32BE(value, 0);
  return bytes;
};

describe('EFF large wordlist', () => {
  it('has the 7,772 words left after the four hyphenated ones', () => {
    expect(EFF_LARGE_WORDLIST).toHaveLength(7772);
    expect(new Set(EFF_LARGE_WORDLIST).size).toBe(7772);
  });

  it('holds only lowercase a-z words', () => {
    expect(EFF_LARGE_WORDLIST.every((word) => /^[a-z]+$/.test(word))).toBe(true);
  });

  it('starts and ends where the EFF list does', () => {
    expect(EFF_LARGE_WORDLIST[0]).toBe('abacus');
    expect(EFF_LARGE_WORDLIST[EFF_LARGE_WORDLIST.length - 1]).toBe('zoom');
  });
});

describe('generateBackupPassword', () => {
  const words = new Set(EFF_LARGE_WORDLIST);

  it('gives five list words with one space between them', () => {
    Array.from({ length: 200 }, generateBackupPassword).forEach((password) => {
      const parts = password.split(' ');

      expect(parts).toHaveLength(5);
      expect(parts.every((part) => words.has(part))).toBe(true);
    });
  });

  it("draws from the phone's secure random source", () => {
    mockRandomBytes.mockClear();

    generateBackupPassword();

    expect(mockRandomBytes).toHaveBeenCalledTimes(5);
    expect(mockRandomBytes).toHaveBeenCalledWith(4);
  });

  it('gives a different password each time', () => {
    const drawn = new Set(Array.from({ length: 100 }, generateBackupPassword));

    expect(drawn.size).toBe(100);
  });
});

describe('randomIndex', () => {
  afterEach(() => {
    mockRandomBytes.mockImplementation(
      (jest.requireActual('crypto') as typeof import('crypto')).randomBytes,
    );
  });

  it('throws away a draw past the last whole multiple of the size', () => {
    /** 2^32 = 3 × 1,431,655,765 + 1, so 0xFFFFFFFF is the one biased value for size 3. */
    mockRandomBytes.mockClear();
    mockRandomBytes.mockReturnValueOnce(uint32(0xffffffff)).mockReturnValueOnce(uint32(4));

    expect(randomIndex(3)).toBe(1);
    expect(mockRandomBytes).toHaveBeenCalledTimes(2);
  });

  it('keeps the last value under the limit', () => {
    mockRandomBytes.mockClear();
    mockRandomBytes.mockReturnValueOnce(uint32(0xfffffffe));

    expect(randomIndex(3)).toBe(0xfffffffe % 3);
    expect(mockRandomBytes).toHaveBeenCalledTimes(1);
  });

  it("covers the word list's whole range", () => {
    mockRandomBytes.mockReturnValueOnce(uint32(0)).mockReturnValueOnce(uint32(7771));

    expect(randomIndex(7772)).toBe(0);
    expect(randomIndex(7772)).toBe(7771);
  });

  it('is uniform (chi-square over 100,000 draws)', () => {
    const size = 10;
    const draws = 100_000;
    const counts = new Array<number>(size).fill(0);
    Array.from({ length: draws }, () => randomIndex(size)).forEach((index) => {
      counts[index] += 1;
    });

    const expected = draws / size;
    const chiSquare = counts.reduce((sum, count) => sum + (count - expected) ** 2 / expected, 0);

    /** 9 degrees of freedom: a fair source exceeds 46 about once in a million runs. */
    expect(chiSquare).toBeLessThan(46);
  });
});
