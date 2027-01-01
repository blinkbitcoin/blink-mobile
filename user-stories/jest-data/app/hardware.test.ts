/*
 * What a story holds in its hands, in the words of hardware.json: that each word there puts
 * the phone in the state it names, and that a word nobody wrote is not passed over.
 */
import { type PlayedServer, phone } from '@blinkbitcoin/story-contract/jest';
import { outOfTheBox } from '@blinkbitcoin/story-contract/jest/testing';
import { hardware } from './hardware';
import list from './hardware.json';

beforeEach(outOfTheBox);

const ask = (address: string) => {
  const [, server] = Object.entries(phone().servers).find(([start]) =>
    address.startsWith(start),
  ) as [string, PlayedServer];
  return server({ method: 'GET', url: new URL(address), body: '' });
};
/** Where a card's or a code's link leads. */
const webAddress = (link: string | null) => String(link).replace(/^lnurl[pw]:/, 'https:');

it('knows every word of the list', () => {
  for (const needs of Object.values(list.stories)) expect(hardware(needs)).toEqual({});
});

it('does not pass over a word it does not know', () => {
  expect(() => hardware({ camera: 'a cat' })).toThrow('the phone has no camera "a cat"');
  expect(() => hardware({ radar: 'on' })).toThrow('the phone has no radar "on"');
  expect(() => hardware({ toString: 'x' })).toThrow('the phone has no toString "x"');
});

describe('the camera', () => {
  it.each([
    ['an invoice', /^lnbcrt1p/],
    ['an expired invoice', /^lnbcrt10u1p/],
    ['a web link', /^https:/],
    ['a sentence', /^Two coffees/],
    ['a withdraw link', /^lnurlw:/],
    ['an address of another chain', /^0x[0-9a-f]{40}$/],
  ])('sees %s', (which, code) => {
    hardware({ camera: which });
    expect(phone().camera.sees()).toMatch(code);
  });

  it('sees nothing', () => {
    hardware({ camera: 'an invoice' });
    hardware({ camera: 'nothing' });
    expect(phone().camera.sees()).toBeNull();
  });

  it('sees what the person copies, once they have', () => {
    hardware({ camera: 'what was copied' });
    expect(phone().camera.sees()).toBeNull();
    phone().clipboard = 'bcrt1q';
    expect(phone().camera.sees()).toBe('bcrt1q');
  });

  it('is refused the app on either phone', () => {
    hardware({ camera: 'refused' });
    expect([...phone().permissions]).toEqual([
      ['android.permission.CAMERA', 'blocked'],
      ['ios.permission.CAMERA', 'blocked'],
    ]);
  });
});

it('puts a code in the photo, or none, and a text on the clipboard', () => {
  hardware({ photo: 'an invoice', clipboard: 'a sentence' });
  expect(phone().photo?.codes[0]).toMatch(/^lnbcrt/);
  expect(phone().clipboard).toMatch(/^Two coffees/);
  hardware({ photo: 'no code' });
  expect(phone().photo).toEqual({ codes: [] });
});

it.each([
  ['no reader', { present: false, card: null }],
  ['no card', { present: true, card: null }],
  ['a damaged card', { present: true, card: 'damaged' }],
  ['a menu', { present: true, card: { texts: ['https://cafe.example/menu.pdf'] } }],
])('has %s at the NFC reader', (which, state) => {
  hardware({ nfc: which });
  expect(phone().nfc).toEqual(state);
});

it('knows whose finger it is, and what they do at the prompts', () => {
  hardware({ finger: 'enrolled', prompts: 'confirm, leave' });
  expect(phone().biometrics).toEqual({
    sensor: 'finger',
    enrolled: true,
    atPrompts: ['confirm', 'leave'],
  });
  hardware({ finger: 'not enrolled', prompts: 'leave' });
  expect(phone().biometrics).toMatchObject({ enrolled: false, atPrompts: ['leave'] });
  hardware({ finger: 'no sensor' });
  expect(phone().biometrics.sensor).toBeNull();
});

describe('the service behind a link', () => {
  const linkOnCard = () => {
    const { card } = phone().nfc;
    return webAddress(card !== null && card !== 'damaged' ? card.texts[0] : null);
  };

  it.each([
    ['works', { status: 'OK' }],
    ['refuses', { status: 'ERROR', reason: 'This voucher was used already' }],
  ])('offers a voucher, and when it %s says so as it is redeemed', (which, redeemed) => {
    hardware({ nfc: 'a withdraw link', service: which });
    const offer = ask(linkOnCard())?.body as { tag: string; callback: string };
    expect(offer.tag).toBe('withdrawRequest');
    expect(ask(`${offer.callback}?k1=x&pr=y`)).toEqual({ status: 200, body: redeemed });
  });

  it('asks to be paid behind a pay link, and for a swap into another coin', () => {
    hardware({ nfc: 'a pay link', service: 'works' });
    const swap = 'https://swap.staging.blink.sv/.well-known/lnurlp/0xab+USDC+Base';
    for (const address of [linkOnCard(), swap])
      expect(ask(address)).toMatchObject({ status: 200, body: { tag: 'payRequest' } });
  });

  it('answers nothing of use while it is down', () => {
    hardware({ nfc: 'a pay link', service: 'is down' });
    expect(ask(linkOnCard())?.status).toBe(503);
  });
});
