import Crypto from 'react-native-quick-crypto';

import { EFF_LARGE_WORDLIST } from './eff-large-wordlist';

/** Five words from the list: 7,772^5 ≈ 2.8 × 10^19, about 64.6 bits, far over the
 *  10^15 guesses a backup password needs. */
const GENERATED_WORD_COUNT = 5;

const UINT32_RANGE = 0x100000000;

/** Unbiased: a draw past the last whole multiple of `size` is thrown away, so every
 *  index is equally likely. */
export const randomIndex = (size: number): number => {
  const limit = Math.floor(UINT32_RANGE / size) * size;
  for (;;) {
    const value = Crypto.randomBytes(4).readUInt32BE(0);
    if (value < limit) return value % size;
  }
};

/** Five lowercase list words with one space between them. */
export const generateBackupPassword = (): string =>
  Array.from(
    { length: GENERATED_WORD_COUNT },
    () => EFF_LARGE_WORDLIST[randomIndex(EFF_LARGE_WORDLIST.length)],
  ).join(' ');
