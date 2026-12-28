/*
 * The phone's NFC reader, through react-native-nfc-manager's own code: what the app asks of
 * the library, and what each phone answers.
 */
import { Platform } from 'react-native';
import { phone } from './phone';
import { moment, outcome, outOfTheBox } from './testing';

const android = Platform.OS === 'android';
beforeEach(outOfTheBox);

/** The library as a start of the app loads it. */
const start = () => {
  jest.resetModules();
  const library = jest.requireActual('react-native-nfc-manager');
  const { default: nfc, Ndef, NfcError } = library;
  return {
    nfc,
    NfcError,
    read: () => nfc.requestTechnology(library.NfcTech.Ndef),
    /** What the app makes of each record on the card. */
    texts: async () =>
      (await nfc.getTag()).ndefMessage?.map((record: { payload: number[] }) =>
        Ndef.text.decodePayload(new Uint8Array(record.payload)),
      ),
  };
};
const onTop = () => phone().running.dialogs.at(-1);

it('is not there, out of the box', async () => {
  const { nfc } = start();
  expect(await nfc.isSupported()).toBe(false);
  // An iPhone's library says it is enabled whatever the phone has.
  expect(await nfc.isEnabled()).toBe(!android);
  await expect(nfc.start()).rejects.toThrow(
    android ? 'no nfc support' : 'Not support in this device',
  );
  expect(await outcome(nfc.cancelTechnologyRequest())).toEqual({ answer: undefined });
});

it('fails by name on what is not simulated', async () => {
  phone().nfc.present = true;
  await expect(start().nfc.writeNdefMessage([1])).rejects.toThrow(
    'writeNdefMessage is not simulated',
  );
});

it('reads what is written on the card held to the phone', async () => {
  phone().nfc = { present: true, card: { texts: ['first', 'zweites ✓'] } };
  const { nfc, read, texts } = start();
  expect([await nfc.isSupported(), await nfc.isEnabled()]).toEqual([true, true]);
  await nfc.start();
  expect(await read()).toBe('Ndef');
  expect(await texts()).toEqual(['first', 'zweites ✓']);
});

it('finds no message on an empty card', async () => {
  phone().nfc = { present: true, card: { texts: [] } };
  const { read, texts } = start();
  await read();
  expect(await texts()).toBeUndefined();
});

it('reads a damaged card, whose text the library then cannot make out', async () => {
  phone().nfc = { present: true, card: 'damaged' };
  const { read, texts } = start();
  await read();
  expect(await texts()).toEqual([null]);
});

it('waits while there is no card, until the app gives up', async () => {
  phone().nfc.present = true;
  const { nfc, NfcError, read } = start();
  const reading = read();
  expect(await outcome(reading)).toBe('nothing');
  void nfc.cancelTechnologyRequest();
  await expect(reading).rejects.toBeInstanceOf(NfcError.UserCancel);
  expect(onTop()).toBeUndefined();
});

it('reads one card at a time, and again once the first is done with', async () => {
  phone().nfc = { present: true, card: { texts: ['one'] } };
  const { nfc, read, texts } = start();
  await read();
  await expect(read()).rejects.toThrow(
    android ? 'You can only issue one request at a time' : 'Duplicated registration',
  );
  await nfc.cancelTechnologyRequest();
  await expect(nfc.getTag()).rejects.toThrow(
    android ? 'no tech request available' : 'No session available',
  );
  await read();
  expect(await texts()).toEqual(['one']);
});

if (android) {
  it('shows nothing of its own on Android: the app says what to do', async () => {
    phone().nfc.present = true;
    expect(await outcome(start().read())).toBe('nothing');
    expect(onTop()).toBeUndefined();
  });
} else {
  it("puts an iPhone's own sheet over the app until the app is done with the card", async () => {
    phone().nfc = { present: true, card: { texts: ['one'] } };
    const { nfc, read } = start();
    await read();
    expect(onTop()).toMatchObject({ title: 'Ready to Scan', message: 'Please tap NFC tags' });
    const alert = { title: 'of the app', message: '', buttons: [], cancelable: false };
    phone().running.dialogs.push(alert);
    await nfc.cancelTechnologyRequest();
    expect(phone().running.dialogs).toEqual([alert]);
  });

  it("ends the read when a person closes an iPhone's sheet, by the only way: its button", async () => {
    phone().nfc.present = true;
    const { NfcError, read } = start();
    const reading = read();
    await moment();
    expect(onTop()).toMatchObject({ cancelable: false, buttons: [{ text: 'Cancel' }] });
    phone().running.dialogs.pop()?.buttons[0]?.onPress?.();
    await expect(reading).rejects.toBeInstanceOf(NfcError.UserCancel);
  });
}
