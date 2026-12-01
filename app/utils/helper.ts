import { MASK_CHAR } from '@app/config/appinfo';
import { Platform } from 'react-native';
import ReactNativeHapticFeedback, { type HapticFeedbackTypes } from 'react-native-haptic-feedback';

// https://stackoverflow.com/questions/2450954/how-to-randomize-shuffle-a-javascript-array
export const shuffle = <T>(array: T[]): T[] => {
  let currentIndex = array.length;
  let temporaryValue: T;
  let randomIndex: number;

  // While there remain elements to shuffle...
  while (currentIndex !== 0) {
    // Pick a remaining element...
    randomIndex = Math.floor(Math.random() * currentIndex);
    currentIndex -= 1;

    // And swap it with the current element.
    temporaryValue = array[currentIndex];
    array[currentIndex] = array[randomIndex];
    array[randomIndex] = temporaryValue;
  }

  return array;
};

export const pickRandomIndices = (total: number, count: number): number[] => {
  const all = Array.from({ length: total }, (_, i) => i);
  return shuffle([...all])
    .slice(0, Math.min(count, total))
    .sort((a, b) => a - b);
};

// Shorten a long text by inserting "..." in the middle, keeping the ends visible.
export const ellipsizeMiddle = (
  text: string,
  options: {
    maxLength: number;
    maxResultLeft: number;
    maxResultRight: number;
  } = {
    maxLength: 50,
    maxResultLeft: 13,
    maxResultRight: 8,
  },
) => {
  const { maxLength, maxResultLeft, maxResultRight } = options;
  if (text.length <= maxLength) return text;

  return `${text.slice(0, maxResultLeft)}...${text.slice(text.length - maxResultRight)}`;
};

export const isIos = Platform.OS === 'ios';

export const normalizeString = (value?: string) => (value ?? '').trim().toLowerCase();

export const maskString = (
  value: string,
  options: {
    visibleRight: number;
    maskChar?: string;
    maskPattern?: RegExp;
  },
) => {
  const { visibleRight, maskChar = MASK_CHAR, maskPattern = /./ } = options;
  const pattern = new RegExp(
    maskPattern.source,
    maskPattern.flags.includes('g') ? maskPattern.flags : `${maskPattern.flags}g`,
  );
  const totalMatches = (value.match(pattern) || []).length;
  let seenMatches = 0;

  return value.replace(pattern, (char) => {
    seenMatches += 1;
    return seenMatches <= totalMatches - visibleRight ? maskChar : char;
  });
};

export const maskDigits = (
  value: string,
  options: {
    visibleRight: number;
    maskChar?: string;
  },
) => maskString(value, { ...options, maskPattern: /\d/ });

export const formatCardDisplayNumber = (
  cardNumber: string,
  showDetails: boolean,
  { totalDigits = 16, groupSize = 4, visibleDigits = 4 } = {},
): string => {
  const digits = cardNumber.replaceAll(' ', '');
  const padded = digits.padStart(totalDigits, MASK_CHAR);
  const masked = showDetails ? padded : maskString(padded, { visibleRight: visibleDigits });
  return (masked.match(new RegExp(`.{1,${groupSize}}`, 'g')) ?? [masked]).join(' ');
};

export const toMinorUnit = (dollars: string): number => Math.round(parseFloat(dollars) * 100);

export const toMajorUnit = (cents: number): number => cents / 100;

export const toNumber = (value: bigint | string | number): number => {
  if (typeof value === 'number') return value;
  const parsed = Number(value);
  if (Number.isNaN(parsed)) return 0;
  return parsed;
};

export const triggerHapticFeedback = (type: keyof typeof HapticFeedbackTypes) =>
  // oxlint-disable-next-line import/no-named-as-default-member -- the shared jest mock of react-native-haptic-feedback exposes only the default object, and specs (e.g. use-intra-ledger-conversion.spec) assert on its trigger; the named export would be undefined in tests
  ReactNativeHapticFeedback.trigger(type, { ignoreAndroidSystemSettings: true });
