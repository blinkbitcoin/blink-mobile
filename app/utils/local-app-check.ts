import Crypto, { type JWK, subtle } from 'react-native-quick-crypto';

/**
 * Firebase App Check for the local backend (docs/local-backend.md), with no Firebase.
 *
 * The local gateway (core's quickstart oathkeeper) trusts App Check tokens signed by
 * Firebase and, for development, ones signed by a dev key that core ships with the
 * quickstart (dev/config/ory/jwks.json, "ONLY FOR DEV"). Core's own tests sign their
 * tokens with it. A token signed here is accepted by that gateway only: staging and
 * production trust Firebase's keys alone, so it is worth nothing outside a local
 * stack, and the key is public in core's repository anyway.
 *
 * Every token gets a fresh `jti`: core rate-limits device-account creation and code
 * requests per jti (two device accounts per jti per day), so one fixed token would
 * run out within a session.
 */

/** quick-crypto's WebCrypto, bound once: its `subtle` export reads as a namespace to the
 *  linter's import rules, which then reject the methods on it. */
const webCrypto: Pick<typeof subtle, 'importKey' | 'sign'> = subtle;

/** Blink's Firebase project: the issuer and audience the gateway expects. */
export const FIREBASE_PROJECT_NUMBER = '72279297366';
const TOKEN_LIFETIME_SECONDS = 60 * 60;
const CLOCK_LEEWAY_SECONDS = 30;

/** The private RSA key, as core's jwks.json holds it. */
export type LocalAppCheckKey = JWK & { kid: string };

const base64Url = (bytes: Uint8Array): string => {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const jsonPart = (value: object): string =>
  base64Url(new TextEncoder().encode(JSON.stringify(value)));

/** An RS256 JWT shaped like the App Check token Firebase issues to a debug provider. */
export const signLocalAppCheckToken = async (
  key: LocalAppCheckKey,
  { now = Date.now(), jti = Crypto.randomUUID() }: { now?: number; jti?: string } = {},
): Promise<string> => {
  const issuedAt = Math.floor(now / 1000);
  const header = { alg: 'RS256', kid: key.kid, typ: 'JWT' };
  const payload = {
    sub: `1:${FIREBASE_PROJECT_NUMBER}:android:local-backend`,
    aud: [`projects/${FIREBASE_PROJECT_NUMBER}`],
    provider: 'debug',
    iss: `https://firebaseappcheck.googleapis.com/${FIREBASE_PROJECT_NUMBER}`,
    // A little ago: the gateway refuses a token from the future, and its clock may be behind.
    iat: issuedAt - CLOCK_LEEWAY_SECONDS,
    exp: issuedAt + TOKEN_LIFETIME_SECONDS,
    jti,
  };
  const signingInput = `${jsonPart(header)}.${jsonPart(payload)}`;
  const cryptoKey = await webCrypto.importKey(
    'jwk',
    key,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await webCrypto.sign(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    new TextEncoder().encode(signingInput),
  );
  return `${signingInput}.${base64Url(new Uint8Array(signature))}`;
};
