import { ZxcvbnFactory } from '@zxcvbn-ts/core';
import * as zxcvbnCommon from '@zxcvbn-ts/language-common';
import * as zxcvbnEn from '@zxcvbn-ts/language-en';
import * as zxcvbnEs from '@zxcvbn-ts/language-es-es';

export const PasswordStrength = {
  Weak: 'weak',
  Medium: 'medium',
  Strong: 'strong',
} as const;

export type PasswordStrength = (typeof PasswordStrength)[keyof typeof PasswordStrength];

export const PasswordShortfall = {
  /** Under 15 characters. */
  TooShort: 'too-short',
  /** 15 or more, but made of words, names, dates or patterns an attacker tries first. */
  Guessable: 'guessable',
} as const;

export type PasswordShortfall = (typeof PasswordShortfall)[keyof typeof PasswordShortfall];

export type PasswordAssessment = {
  strength: PasswordStrength;
  /** Why it isn't Strong yet, for the tip card; null once it is. */
  shortfall: PasswordShortfall | null;
  /** How far along the meter is, 0 to 1: it grows with every character and stops at
   *  the end of its level, so the bar and the label under it always agree. */
  progress: number;
};

export const MIN_BACKUP_PASSWORD_LENGTH = 15;
const MEDIUM_FROM = 12;

/** The guess floor (blink-wip#2005 A3): an estimate under 10^15 is guessable. */
const MIN_GUESSES_LOG10 = 15;

/** How many characters the estimate reads. Past this a password is strong anyway, and
 *  the cap bounds the work a pasted wall of text costs. It isn't a length limit. */
const MAX_CHECKED_LENGTH = 256;

/** Words every Blink backup password is likely to borrow, besides the caller's own
 *  (the Lightning address username). */
const BLINK_USER_INPUTS: readonly string[] = ['blink', 'bitcoin', 'wallet'];

const LEVEL_SPAN = 1 / 3;

let checker: ZxcvbnFactory | null = null;

/** Built on first use: the dictionaries are megabytes of words, and Metro's inline
 *  requires keep them out of memory until here. */
const getChecker = (): ZxcvbnFactory => {
  if (!checker) {
    checker = new ZxcvbnFactory({
      dictionary: {
        ...zxcvbnCommon.dictionary,
        ...zxcvbnEn.dictionary,
        ...zxcvbnEs.dictionary,
      },
      graphs: zxcvbnCommon.adjacencyGraphs,
      useLevenshteinDistance: true,
      maxLength: MAX_CHECKED_LENGTH,
    });
  }
  return checker;
};

/** Loads the dictionaries and builds their word index, which the first estimate would
 *  otherwise pay for mid-typing. Call it when the password screen opens. An empty
 *  string skips the matchers, so it would build nothing. */
export const preloadBackupPasswordChecker = (): void => {
  getChecker().check('warmup');
};

const isGuessable = (password: string, userInputs: readonly string[]): boolean => {
  const { guessesLog10 } = getChecker().check(password, [...BLINK_USER_INPUTS, ...userInputs]);
  return guessesLog10 < MIN_GUESSES_LOG10;
};

/**
 * Weak from the first character up to 11, Medium at 12 to 14, and at 15 or more
 * Strong, or Medium when the estimate is under 10^15 guesses. Only Strong is accepted.
 * Pass the password normalized the way the backup file uses it, so the length and the
 * estimate are of what actually protects the backup. Null when it's empty.
 */
export const assessPassword = (
  password: string,
  userInputs: readonly string[] = [],
): PasswordAssessment | null => {
  /** Code points, so an emoji or an accented letter counts as one character. */
  const length = [...password].length;
  if (length === 0) return null;
  if (length < MEDIUM_FROM) {
    return {
      strength: PasswordStrength.Weak,
      shortfall: PasswordShortfall.TooShort,
      progress: (length / MEDIUM_FROM) * LEVEL_SPAN,
    };
  }
  if (length < MIN_BACKUP_PASSWORD_LENGTH) {
    const intoMedium = (length - MEDIUM_FROM + 1) / (MIN_BACKUP_PASSWORD_LENGTH - MEDIUM_FROM + 1);
    return {
      strength: PasswordStrength.Medium,
      shortfall: PasswordShortfall.TooShort,
      progress: LEVEL_SPAN + intoMedium * LEVEL_SPAN,
    };
  }
  if (isGuessable(password, userInputs)) {
    return {
      strength: PasswordStrength.Medium,
      shortfall: PasswordShortfall.Guessable,
      progress: 2 * LEVEL_SPAN,
    };
  }
  return { strength: PasswordStrength.Strong, shortfall: null, progress: 1 };
};
