import { webcrypto } from 'node:crypto';
import jwks from '../../dev/vendor/blink-quickstart/dev/config/ory/jwks.json';
import {
  FIREBASE_PROJECT_NUMBER,
  type LocalAppCheckKey,
  signLocalAppCheckToken,
} from './local-app-check';

let mockUuid = 0;
// Node's own WebCrypto stands in for quick-crypto's, so the signature is a real one.
jest.mock('react-native-quick-crypto', () => ({
  __esModule: true,
  default: { randomUUID: () => `jti-${++mockUuid}` },
  subtle: jest.requireActual<typeof import('node:crypto')>('node:crypto').webcrypto.subtle,
}));

const [devKey] = jwks.keys as LocalAppCheckKey[];
if (devKey === undefined) throw new Error("core's quickstart jwks.json holds no key");

const decodePart = (part: string): Record<string, unknown> =>
  JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));

const verifies = async (token: string): Promise<boolean> => {
  const [header, payload, signature] = token.split('.');
  const publicKey = await webcrypto.subtle.importKey(
    'jwk',
    { kty: 'RSA', n: devKey.n, e: devKey.e },
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify'],
  );
  return webcrypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    publicKey,
    Buffer.from(signature ?? '', 'base64url'),
    new TextEncoder().encode(`${header}.${payload}`),
  );
};

describe('signLocalAppCheckToken', () => {
  it("signs with core's dev key, so the local gateway can verify it with the key's public half", async () => {
    const token = await signLocalAppCheckToken(devKey);

    expect(token.split('.')).toHaveLength(3);
    await expect(verifies(token)).resolves.toBe(true);
  });

  it('names the key and the claims the gateway checks: issuer, audience and a debug provider', async () => {
    const token = await signLocalAppCheckToken(devKey, { now: 1_800_000_000_000, jti: 'one' });
    const [header, payload] = token.split('.');

    expect(decodePart(header ?? '')).toEqual({ alg: 'RS256', kid: devKey.kid, typ: 'JWT' });
    expect(decodePart(payload ?? '')).toEqual({
      sub: `1:${FIREBASE_PROJECT_NUMBER}:android:local-backend`,
      aud: [`projects/${FIREBASE_PROJECT_NUMBER}`],
      provider: 'debug',
      iss: `https://firebaseappcheck.googleapis.com/${FIREBASE_PROJECT_NUMBER}`,
      iat: 1_800_000_000,
      exp: 1_800_003_600,
      jti: 'one',
    });
  });

  it('gives every token its own jti, so per-jti rate limits never run out', async () => {
    const first = decodePart((await signLocalAppCheckToken(devKey)).split('.')[1] ?? '');
    const second = decodePart((await signLocalAppCheckToken(devKey)).split('.')[1] ?? '');

    expect(first.jti).not.toBe(second.jti);
  });

  it('is rejected by a key it was not signed with', async () => {
    const token = await signLocalAppCheckToken(devKey);
    const [header, payload] = token.split('.');
    const tampered = `${header}.${payload}x.${token.split('.')[2]}`;

    await expect(verifies(tampered)).resolves.toBe(false);
  });
});
