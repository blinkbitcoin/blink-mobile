import { store } from '@blinkbitcoin/story-contract/web-app/phone';

const modes = store('lnurl-mode');
const LNURL_MODE = /^https:\/\/staging\.blink\.sv\/lnurlpay\/([^/]+)\/(recover|mode)$/;

/**
 * Blink's LNURL server, as far as the app asks it: the mode a non-custodial wallet holds
 * there. It knows no wallet at first, and learns a wallet's mode when the app tells it.
 */
export const lnurlServer = (url: string, body: unknown): Response | null => {
  const [, wallet = '', route] = LNURL_MODE.exec(url) ?? [];
  if (route === undefined) return null;
  if (route === 'mode') modes.set(wallet, String(JSON.parse(String(body)).mode));
  const mode = modes.get(wallet);
  return mode === null ? new Response('user not found', { status: 404 }) : Response.json({ mode });
};
