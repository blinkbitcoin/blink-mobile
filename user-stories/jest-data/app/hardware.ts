// What a story holds in its hands: what is before the phone's camera, which card is at its NFC
// reader, whose finger is enrolled. The generated test asks for it by the words of
// app/hardware.json, as a fixture of the phone's own (`runFixture("hardware", …)`), where the
// Maestro flow needs a person and a physical phone.
import { type PlayedServer, phone } from '@blinkbitcoin/story-contract/jest';

/**
 * An invoice for "A coffee" with no amount, on the test network, good for a hundred years and
 * paid to nobody: its key is the hash of the words "story key".
 */
const INVOICE =
  'lnbcrt1p54qucqpp5c3urv8ngdxhjt9cxs23v2wt84k7g53hfg200m3jtjc63el2juylssp5kv3p6n9729w2pfj3y7nuy3mlm89f8vztrlq5vdvu6auktseqg5xqdqdgysxxmmxvejk2xq8z7pjyuqcqzys9qypqsq3vmk49ye8zndklgqwckp3zx9ehgwjalszdwflnhnceauxjmwc8x8ttyamjgp2vpx2szmetcc4ufgvu03val7fx95vahg4yxrkkndfmsq3dp7dp';
/** The one the app's own test scenario for an expired invoice pastes. */
const EXPIRED =
  'lnbcrt10u1p04uyqqpp5qqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqypsdqvv4u8q6tjv4jqxqzpucqpf2z5lhuevq3d5lfjslgnfzr4377m5qxp0s66ltk7j96n65nxz4xkspvsjse4ywgnxlfr6ex0ymze2r23yht0g08z5l0sjmml2ukqcmxsqjl0lae';
const SENTENCE = 'Two coffees and a cake';
/**
 * The app offers to open this one. It takes a link with one plain word after the host
 * (https://cafe.example/menu) for a payment address, and refuses it.
 */
const WEB_LINK = 'https://cafe.example/menu.pdf';

/** The shop and the voucher behind the links, and the address the app swaps coins at. */
const SERVICE = 'https://cafe.example/lnurl';
const SWAPS = 'https://swap.staging.blink.sv/';
const LINK = {
  withdraw: 'lnurlw://cafe.example/lnurl/voucher',
  pay: 'lnurlp://cafe.example/lnurl/till',
};

const CODES: Readonly<Record<string, string>> = {
  'an invoice': INVOICE,
  'an expired invoice': EXPIRED,
  'a web link': WEB_LINK,
  'a sentence': SENTENCE,
  'a withdraw link': LINK.withdraw,
  // An Ethereum address, which the app offers to pay by a swap into one of several coins.
  'an address of another chain': `0x${'ab'.repeat(20)}`,
};

type Set = () => void;
type Words = Readonly<Record<string, Set>>;

const LIMITS = { sats1: 1_000, sats100000: 100_000_000 };
/** The LNURL service's answers (LUD-03 a withdraw link, LUD-06 a pay link). */
const service = (answer: 'works' | 'refuses' | 'is down'): PlayedServer => {
  return ({ url }) => {
    if (answer === 'is down') return { status: 503, body: 'down for maintenance' };
    if (url.pathname.endsWith('/voucher'))
      return {
        status: 200,
        body: {
          tag: 'withdrawRequest',
          callback: `${SERVICE}/redeem`,
          k1: 'one-voucher',
          defaultDescription: 'A voucher',
          minWithdrawable: LIMITS.sats1,
          maxWithdrawable: LIMITS.sats100000,
        },
      };
    if (url.pathname.endsWith('/redeem'))
      return {
        status: 200,
        body:
          answer === 'refuses'
            ? { status: 'ERROR', reason: 'This voucher was used already' }
            : { status: 'OK' },
      };
    return {
      status: 200,
      body: {
        tag: 'payRequest',
        callback: `${SERVICE}/pay`,
        minSendable: LIMITS.sats1,
        maxSendable: LIMITS.sats100000,
        metadata: '[["text/plain","The till"]]',
      },
    };
  };
};
const serve = (answer: Parameters<typeof service>[0]): Set => {
  return () =>
    Object.assign(phone().servers, { [SERVICE]: service(answer), [SWAPS]: service(answer) });
};

/** What `make` does with each of the codes above. */
const eachCode = (make: (code: string) => void): Words =>
  Object.fromEntries(Object.entries(CODES).map(([name, code]) => [name, () => make(code)]));
const nfc = (card: ReturnType<typeof phone>['nfc']['card']): Set => {
  return () => {
    phone().nfc = { present: true, card };
  };
};
const finger = (has: Partial<ReturnType<typeof phone>['biometrics']>): Set => {
  return () => Object.assign(phone().biometrics, has);
};

const HARDWARE: Readonly<Record<string, Words>> = {
  /** What the camera sees; `refused` is a person who does not let the app look. */
  camera: {
    ...eachCode((code) => {
      phone().camera.sees = () => code;
    }),
    nothing: () => {
      phone().camera.sees = () => null;
    },
    'what was copied': () => {
      phone().camera.sees = () => phone().clipboard || null;
    },
    refused: () => {
      for (const system of ['android', 'ios'])
        phone().permissions.set(`${system}.permission.CAMERA`, 'blocked');
    },
  },
  photo: {
    ...eachCode((code) => {
      phone().photo = { codes: [code] };
    }),
    'no code': () => {
      phone().photo = { codes: [] };
    },
  },
  clipboard: eachCode((code) => {
    phone().clipboard = code;
  }),
  nfc: {
    'no reader': () => {
      phone().nfc = { present: false, card: null };
    },
    'no card': nfc(null),
    'a menu': nfc({ texts: [WEB_LINK] }),
    'a pay link': nfc({ texts: [LINK.pay] }),
    'a withdraw link': nfc({ texts: [LINK.withdraw] }),
    'a damaged card': nfc('damaged'),
  },
  finger: {
    enrolled: finger({ enrolled: true }),
    'not enrolled': finger({ enrolled: false }),
    'no sensor': finger({ sensor: null }),
  },
  /** What the person does at each prompt to come. */
  prompts: {
    leave: finger({ atPrompts: ['leave'] }),
    'confirm, leave': finger({ atPrompts: ['confirm', 'leave'] }),
  },
  service: { works: serve('works'), refuses: serve('refuses'), 'is down': serve('is down') },
};

/** Gives the phone what a story needs in hand; a word nobody wrote here fails by name. */
export const hardware = (needs: Record<string, string>): Record<string, string> => {
  for (const [what, which] of Object.entries(needs)) {
    const set = Object.hasOwn(HARDWARE, what) ? HARDWARE[what][which] : undefined;
    if (!set) throw new Error(`hardware: the phone has no ${what} "${which}"`);
    set();
  }
  return {};
};
