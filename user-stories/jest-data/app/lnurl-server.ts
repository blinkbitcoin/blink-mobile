// Blink's LNURL server, as far as the app's own client of it goes (app/self-custodial/
// lnurl-server-mode.ts): the mode a wallet holds there, asked at a restore (`recover`) and
// told after one (`mode`). The real one for a test-network wallet is Blink's staging, which a
// test never reaches, and the app has no setting that sends a wallet to a local one. So the
// test plays it. Every answer here is one the real server gave: the same image runs in the
// local backend (dev/docker-compose.lock.yml, `lnurl-server`), and was asked through its
// gateway with a key of its own for each case below. It answers under its own host name,
// which the app does not sign for, so it cannot answer the app itself.
//
// It starts each story knowing no wallet, and learns a wallet's mode when the app tells it,
// as the real one does. Its other routes (a Lightning address, payment notes) are not played:
// the wallet library asks those, and goes without, as before.
import { createPublicKey, ECDH, verify } from 'node:crypto';
import type { PlayedServer } from '@blinkbitcoin/story-contract/jest';

/** The app's own messages, and the wallet library's, which the server verifies alongside. */
const APP_MESSAGE = 'blink-lnurl:v1';
const LIBRARY_MESSAGE = 'breez-lnurl:v2';
const MODES = ['enhanced', 'anon'];
/** Half the curve's order: the server takes a signature only in its low-S form. */
const HALF_ORDER = 0x7fffffffffffffffffffffffffffffff5d576e7357a4501ddfe92f46681b20a0n;

type Held = { mode: string; timestamp: number };
type Sent = { signature?: unknown; timestamp?: unknown; mode?: unknown };

const base64 = (hex: string) => Buffer.from(hex, 'hex').toString('base64url');

/** The key a wallet signs with, from the compressed form in the address; null when it is none. */
const keyOf = (pubkey: string) => {
  try {
    const point = ECDH.convertKey(pubkey, 'secp256k1', 'hex', 'hex', 'uncompressed') as string;
    const jwk = {
      kty: 'EC',
      crv: 'secp256k1',
      x: base64(point.slice(2, 66)),
      y: base64(point.slice(66)),
    };
    return createPublicKey({ key: jwk, format: 'jwk' });
  } catch {
    return null;
  }
};

const lowS = (der: Buffer): boolean => {
  const s = der.subarray(6 + der[3], 6 + der[3] + der[5 + der[3]]);
  return s.length > 0 && BigInt(`0x${s.toString('hex')}`) <= HALF_ORDER;
};

/** The server rebuilds the message the wallet signed: the fields LF-joined, version first. */
const signedBy = (
  key: ReturnType<typeof createPublicKey>,
  signature: Buffer,
  fields: string[],
): boolean => lowS(signature) && verify('sha256', Buffer.from(fields.join('\n')), key, signature);

export const blinkLnurlServer = (): PlayedServer => {
  const wallets = new Map<string, Held>();
  return ({ method, url, body }) => {
    const [, pubkey, route] = /^\/lnurlpay\/([^/]+)\/(recover|mode)$/.exec(url.pathname) ?? [];
    if (method !== 'POST' || pubkey === undefined) return null;
    const key = /^[0-9a-f]{66}$/i.test(pubkey) ? keyOf(pubkey) : null;
    if (!key) return { status: 400, body: 'invalid pubkey' };
    let sent: Sent;
    try {
      sent = JSON.parse(body) as Sent;
    } catch {
      return { status: 400, body: 'Failed to parse the request body as JSON' };
    }
    const { signature, timestamp, mode } = sent;
    if (
      typeof signature !== 'string' ||
      !Number.isSafeInteger(timestamp) ||
      (timestamp as number) < 0
    )
      return { status: 422, body: 'Failed to deserialize the JSON body into the target type' };
    if (route === 'mode' && !MODES.includes(mode as string))
      return { status: 400, body: 'invalid_mode' };
    if (!/^([0-9a-f]{2})+$/i.test(signature)) return { status: 400, body: 'invalid signature' };
    // How far a timestamp may be from the server's clock is not known here, and not played:
    // the server took one ten minutes old and refused one an hour old.
    const said = Buffer.from(signature, 'hex');
    const fields = [
      route,
      url.host,
      pubkey,
      ...(route === 'mode' ? [String(mode)] : []),
      String(timestamp),
    ];
    const fromApp = signedBy(key, said, [APP_MESSAGE, ...fields]);
    if (!fromApp && !(route === 'recover' && signedBy(key, said, [LIBRARY_MESSAGE, ...fields])))
      return { status: 400, body: `invalid signature for domain '${url.host}'` };

    const held = wallets.get(pubkey);
    if (route === 'recover') {
      // The wallet library's recover asks for the wallet's Lightning address, and a wallet
      // with a mode and no address is still "not found" to it.
      if (!held || !fromApp) return { status: 404, body: 'user not found' };
      return { status: 200, body: { mode: held.mode } };
    }
    if (held && (timestamp as number) <= held.timestamp)
      return { status: 409, body: 'mode_request_not_newer' };
    wallets.set(pubkey, { mode: mode as string, timestamp: timestamp as number });
    return { status: 200, body: { mode } };
  };
};
