// What Android's number keyboards let into a field: a letter typed at one goes nowhere.

const ALLOWED: Readonly<Record<string, RegExp>> = {
  'number-pad': /^\d*$/,
  numeric: /^[\d.,-]*$/,
  'decimal-pad': /^[\d.,]*$/,
  'phone-pad': /^[\d+*#().,\-/ N;]*$/,
};

/** Whether a field with this keyboard takes what is typed. */
export const takes = (keyboardType: string | undefined, typed: string | null): boolean =>
  ALLOWED[keyboardType ?? '']?.test(typed ?? '') ?? true;
