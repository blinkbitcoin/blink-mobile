// Blink's UI strings, from the app's English locale: the step library names buttons and
// screens by these, never by a copy, so a renamed label shows up here and not on an emulator.
import en from '../../app/i18n/en/index.ts';

/** The English string at a dotted path of the locale (`HomeScreen.send`); fails if there is none. */
export const appString = (path: string): string => {
  const value = path
    .split('.')
    .reduce<unknown>((node, key) => (node as Record<string, unknown> | undefined)?.[key], en);
  if (typeof value !== 'string') throw new Error(`app/i18n/en has no string at ${path}`);
  return value;
};

/**
 * Texts the app draws without translating them, which a step may still name: the digits of
 * the PIN keypad.
 */
const DRAWN = {
  keypadDigits: [...'0123456789'],
  lightningAddressPlaceholder: 'SatoshiNakamoto',
  qrCodeA11y: 'QR-Code',
  setLightningAddressButtonA11y: 'Set Lightning address button',
  confirmButtonA11y: 'Confirm button',
  restoreWalletButtonA11y: 'Restore wallet button',
  unclaimedDepositBannerA11y: 'unclaimed-deposit-banner',
  copiedDescription: 'Description has been copied to clipboard',
  depositFeePrefix: 'Deposit fee:',
  tryAgainInPrefix: 'Try again in',
};

/** The locale, and the texts drawn untranslated, for the story-contract config's string check. */
export default { ...en, storyContractDrawn: DRAWN };
