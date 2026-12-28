/*
 * Blink's LNURL server as the test plays it: what it takes from a wallet that signs with a key
 * of its own, and above all what it refuses. Every status and text is one the real server gave.
 */
import { ECDH, generateKeyPairSync, type KeyObject, sign } from 'node:crypto';
import { blinkLnurlServer } from './lnurl-server';

const HOST = 'staging.blink.sv';
const HALF_ORDER = 0x7fffffffffffffffffffffffffffffff5d576e7357a4501ddfe92f46681b20a0n;

type Wallet = { pubkey: string; privateKey: KeyObject };
const newWallet = (): Wallet => {
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'secp256k1' });
  const { x = '', y = '' } = publicKey.export({ format: 'jwk' });
  const point = Buffer.concat([
    Buffer.from([4]),
    Buffer.from(x, 'base64url'),
    Buffer.from(y, 'base64url'),
  ]);
  const pubkey = ECDH.convertKey(point, 'secp256k1', undefined, 'hex', 'compressed') as string;
  return { pubkey, privateKey };
};

/** S of a DER signature: the second of its two integers. */
const sOf = (der: Buffer): bigint => {
  const from = 4 + der[3] + 2;
  return BigInt(`0x${der.subarray(from).toString('hex')}`);
};
/** Signed anew until S falls in the half asked for: a signature's S is as good as a coin toss. */
const signed = (wallet: Wallet, message: string, half: 'low' | 'high' = 'low'): string => {
  for (;;) {
    const der = sign('sha256', Buffer.from(message), wallet.privateKey);
    if (sOf(der) <= HALF_ORDER === (half === 'low')) return der.toString('hex');
  }
};

const url = (path: string) => new URL(`https://${HOST}/lnurlpay/${path}`);
const post = (path: string, body: unknown) => ({
  method: 'POST',
  url: url(path),
  body: typeof body === 'string' ? body : JSON.stringify(body),
});
const message = (...fields: (string | number)[]) => ['blink-lnurl:v1', ...fields].join('\n');

const tell = (wallet: Wallet, mode: string, timestamp: number) =>
  post(`${wallet.pubkey}/mode`, {
    mode,
    timestamp,
    signature: signed(wallet, message('mode', HOST, wallet.pubkey, mode, timestamp)),
  });
const ask = (wallet: Wallet, timestamp: number) =>
  post(`${wallet.pubkey}/recover`, {
    timestamp,
    signature: signed(wallet, message('recover', HOST, wallet.pubkey, timestamp)),
  });

describe("Blink's LNURL server, played by the test", () => {
  const wallet = newWallet();
  let server = blinkLnurlServer();
  beforeEach(() => {
    server = blinkLnurlServer();
  });

  it('knows no wallet at first', () => {
    expect(server(ask(wallet, 1))).toEqual({ status: 404, body: 'user not found' });
  });

  it('tells a restored wallet the mode it was told before', () => {
    expect(server(tell(wallet, 'enhanced', 1))).toEqual({
      status: 200,
      body: { mode: 'enhanced' },
    });
    expect(server(ask(wallet, 2))).toEqual({ status: 200, body: { mode: 'enhanced' } });
  });

  it('keeps the newest mode, and one wallet apart from another', () => {
    server(tell(wallet, 'enhanced', 1));
    expect(server(tell(wallet, 'anon', 2))).toEqual({ status: 200, body: { mode: 'anon' } });
    expect(server(ask(wallet, 3))).toEqual({ status: 200, body: { mode: 'anon' } });
    expect(server(ask(newWallet(), 3))).toEqual({ status: 404, body: 'user not found' });
  });

  it.each([5, 4])('refuses a mode dated %i once it holds one dated 5', (timestamp) => {
    server(tell(wallet, 'enhanced', 5));
    expect(server(tell(wallet, 'anon', timestamp))).toEqual({
      status: 409,
      body: 'mode_request_not_newer',
    });
    expect(server(ask(wallet, 6))).toEqual({ status: 200, body: { mode: 'enhanced' } });
  });

  it("answers the wallet library's own recover as a wallet with no address", () => {
    server(tell(wallet, 'enhanced', 1));
    const said = ['breez-lnurl:v2', 'recover', HOST, wallet.pubkey, 2].join('\n');
    const request = { timestamp: 2, signature: signed(wallet, said) };
    expect(server(post(`${wallet.pubkey}/recover`, request))).toEqual({
      status: 404,
      body: 'user not found',
    });
  });

  it("takes no mode signed the wallet library's way", () => {
    const said = ['breez-lnurl:v2', 'mode', HOST, wallet.pubkey, 'anon', 2].join('\n');
    const request = { mode: 'anon', timestamp: 2, signature: signed(wallet, said) };
    expect(server(post(`${wallet.pubkey}/mode`, request))?.status).toBe(400);
  });

  it.each([
    ['signed by another wallet', () => signed(newWallet(), recover(2))],
    ['signed for another time', () => signed(wallet, recover(3))],
    ['in its high-S form', () => signed(wallet, recover(2), 'high')],
    ['cut short', () => signed(wallet, recover(2)).slice(0, 40)],
    ['of a single byte', () => '30'],
  ])('refuses a signature %s', (_what, signature) => {
    expect(
      server(post(`${wallet.pubkey}/recover`, { timestamp: 2, signature: signature() })),
    ).toEqual({ status: 400, body: `invalid signature for domain '${HOST}'` });
  });
  const recover = (timestamp: number) => message('recover', HOST, wallet.pubkey, timestamp);

  it('refuses a signature that is no hexadecimal', () => {
    const request = { timestamp: 2, signature: 'not hex' };
    expect(server(post(`${wallet.pubkey}/recover`, request))).toEqual({
      status: 400,
      body: 'invalid signature',
    });
  });

  it('refuses a mode it does not know', () => {
    expect(server(tell(wallet, 'loud', 1))).toEqual({ status: 400, body: 'invalid_mode' });
  });

  it.each([
    ['no signature', { timestamp: 1 }],
    ['no time', { signature: 'aa' }],
    ['a time that is no whole number', { signature: 'aa', timestamp: 1.5 }],
    ['a time before the clock began', { signature: 'aa', timestamp: -1 }],
  ])('cannot read a request with %s', (_what, request) => {
    expect(server(post(`${wallet.pubkey}/recover`, request))).toEqual({
      status: 422,
      body: 'Failed to deserialize the JSON body into the target type',
    });
  });

  it('cannot read a body that is no JSON', () => {
    expect(server(post(`${wallet.pubkey}/recover`, 'hello'))).toEqual({
      status: 400,
      body: 'Failed to parse the request body as JSON',
    });
  });

  it.each([
    ['no key at all', 'satoshi'],
    ['a point off the curve', `02${'ff'.repeat(32)}`],
  ])('refuses an address with %s', (_what, pubkey) => {
    expect(server(post(`${pubkey}/recover`, {}))).toEqual({
      status: 400,
      body: 'invalid pubkey',
    });
  });

  it('plays no other route, and nothing but a POST', () => {
    expect(server(post(`${wallet.pubkey}/metadata`, {}))).toBeNull();
    expect(server(post('available/satoshi', {}))).toBeNull();
    expect(server({ ...ask(wallet, 1), method: 'GET' })).toBeNull();
  });
});
