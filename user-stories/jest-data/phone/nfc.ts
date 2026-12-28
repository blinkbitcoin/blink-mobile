import { Buffer } from 'node:buffer';
import { type Phone, phone, type SystemDialog, strict } from './phone';

type Card = NonNullable<Phone['nfc']['card']>;
type Answer = (error: unknown, result?: unknown) => void;
/** A read the app asked for: the card it found, or who waits for one, and an iPhone's sheet. */
type Reading = { waiting: Answer | null; card: Card | null; sheet: SystemDialog | null };

/** A record of text as it is written on a card: its language, then the text. */
const record = (text: readonly number[]) => ({
  tnf: 1,
  type: [...Buffer.from('T')],
  id: phone().platform === 'android' ? '' : [],
  payload: [2, ...Buffer.from('en'), ...text],
});

/** What a card gives the library. A damaged one breaks off in the middle of a letter. */
const written = (card: Card) => {
  if (card === 'damaged') return { ndefMessage: [record([...Buffer.from('✓')].slice(0, 2))] };
  if (card.texts.length === 0) return {};
  return { ndefMessage: card.texts.map((text) => record([...Buffer.from(text)])) };
};

/**
 * The phone's NFC reader: the native module react-native-nfc-manager speaks to. The library
 * itself runs as it is, so its errors and how it reads a card's text are its own. The words
 * here are those of the library's native code: NfcManager.java and NfcErrorCodes.java on
 * Android, RNNfcManager.swift and RNNfcSessionDelegateProxy.swift on an iPhone.
 *
 * While an iPhone reads, its own sheet is over the app until the app ends the read or the person
 * taps its button, the only way out it has; Android shows nothing. Not simulated: an iPhone gives up by itself after a minute,
 * and tells the app of a sheet that closed, which this app does not listen for.
 */
export const nfcModule = () => {
  const android = () => phone().platform === 'android';
  /** An emitter of events tells its native module how many listen. */
  const nothing = (): void => {};
  let listening = false;
  let reading: Reading | null = null;

  /** The read is over, and an app still waiting for a card is told so. */
  const end = (): void => {
    const ended = reading;
    reading = null;
    const { dialogs } = phone().running;
    if (ended?.sheet && dialogs.includes(ended.sheet))
      dialogs.splice(dialogs.indexOf(ended.sheet), 1);
    ended?.waiting?.(android() ? 'cancelled' : 'NFCError:200');
  };

  const sheet = (message: string): SystemDialog => ({
    title: 'Ready to Scan',
    message,
    buttons: [{ text: 'Cancel', onPress: end }],
    cancelable: false,
  });

  return strict('NfcManager', {
    // The library asks which of these the phone tells it of by itself. None are simulated.
    onDiscoverTag: undefined,
    onDiscoverBackgroundTag: undefined,
    onSessionClosed: undefined,
    onStateChanged: undefined,
    addListener: nothing,
    removeListeners: nothing,
    isSupported: (_technology: string, answer: Answer) => answer(null, phone().nfc.present),
    isEnabled: (answer: Answer) => answer(null, phone().nfc.present),
    start: (answer: Answer) => {
      if (phone().nfc.present) answer(null);
      else answer(android() ? 'no nfc support' : 'Not support in this device');
    },
    hasTagEventRegistration: (answer: Answer) => answer(null, listening),
    registerTagEvent: (_options: unknown, answer: Answer) => {
      listening = true;
      answer(null);
    },
    unregisterTagEvent: (answer: Answer) => {
      listening = false;
      answer(null);
    },
    requestTechnology: (
      [technology]: string[],
      options: { alertMessage: string },
      answer: Answer,
    ) => {
      if (reading) {
        answer(android() ? 'You can only issue one request at a time' : 'Duplicated registration');
        return;
      }
      const asked: Reading = {
        waiting: answer,
        card: null,
        sheet: android() ? null : sheet(options.alertMessage),
      };
      reading = asked;
      if (asked.sheet) phone().running.dialogs.push(asked.sheet);
      const { card } = phone().nfc;
      if (!card) return;
      asked.card = card;
      asked.waiting = null;
      answer(null, technology);
    },
    getTag: (_readNdef: boolean, answer: Answer) => {
      if (reading?.card) answer(null, written(reading.card));
      else answer(android() ? 'no tech request available' : 'No session available');
    },
    cancelTechnologyRequest: (answer: Answer) => {
      end();
      answer(null);
    },
  });
};
