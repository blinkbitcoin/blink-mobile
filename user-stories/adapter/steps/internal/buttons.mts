// What a story calls a button, and the name Blink gives it.
import { appString } from '../../app-strings.mts';

const SET_ADDRESS = appString('SetAddressModal.setLightningAddress');
const CONFIRM = appString('common.confirm');
const RESTORE = appString('RestoreScreen.restore');

/**
 * The buttons that share their text with something above them on the same screen, a title or a
 * step of the progress bar: the app names each by its text and what it is for, and an iPhone
 * finds only the first of two things with one name.
 */
const FULL_NAMES: Record<string, string> = {
  [SET_ADDRESS]: `${SET_ADDRESS}, ${CONFIRM}`,
  [CONFIRM]: `${CONFIRM}, ${appString('SecurityScreen.pinTitle')}`,
  [RESTORE]: `${RESTORE}, ${appString('BackupScreen.ManualBackup.Phrase.headerTitle')}`,
};

/** The name of the button that reads `label`, with or without the word "button" after it. */
export const buttonName = (label: string): string => {
  const reads = label.replace(/ button$/, '');
  return FULL_NAMES[reads] ?? reads;
};

/** The name of anything a story points at: only one that ends in "button" is a button's. */
export const nameOf = (label: string): string =>
  label.endsWith(' button') ? buttonName(label) : label;
