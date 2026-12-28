// The hosts the app knows, answered without leaving this computer. The page may reach its own
// server and nothing else; what the app sends to one of these goes there instead, and a host
// that is not listed stays out of reach.
import { store } from './phone.ts';

const here = location.origin;
const socket = here.replace(/^http/, 'ws');

/** The computer, as an Android emulator calls it: the app reads its own address from it. */
export const COMPUTER = '10.0.2.2';

const PLAYED: readonly (readonly [from: string, to: string])[] = [
  [`http://${COMPUTER}:${location.port}`, here],
  [`ws://${COMPUTER}:${location.port}`, socket],
  // A debug build pays an address on staging at the local backend, at the port it has unless
  // told otherwise (app/utils/lnurl-fetch.ts).
  [`http://${COMPUTER}:8082`, here],
  // The places of the map, played by the page's server (user-stories/adapter/network/btcmap.mts).
  ['https://cdn.static.btcmap.org/api/v4/places.json', `${here}/btcmap/places.json`],
  ['https://api.btcmap.org/v4', `${here}/btcmap/v4`],
  // A debug build starts on Blink's staging servers. A story never reaches them: the local
  // backend, the same software, answers in their place.
  ['https://api.staging.blink.sv', here],
  ['wss://ws.staging.blink.sv/graphql', `${socket}/graphqlws`],
];

const nearby = (url: string): string => {
  const [from, to] = PLAYED.find(([prefix]) => url.startsWith(prefix)) ?? ['', ''];
  return to + url.slice(from.length);
};

const modes = store('lnurl-mode');
const LNURL_MODE = /^https:\/\/staging\.blink\.sv\/lnurlpay\/([^/]+)\/(recover|mode)$/;

/**
 * Blink's LNURL server, as far as the app asks it: the mode a non-custodial wallet holds
 * there. It knows no wallet at first, and learns a wallet's mode when the app tells it.
 */
const lnurlServer = (url: string, body: unknown): Response | null => {
  const [, wallet = '', route] = LNURL_MODE.exec(url) ?? [];
  if (route === undefined) return null;
  if (route === 'mode') modes.set(wallet, String(JSON.parse(String(body)).mode));
  const mode = modes.get(wallet);
  return mode === null ? new Response('user not found', { status: 404 }) : Response.json({ mode });
};

const webFetch = globalThis.fetch.bind(globalThis);
globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  if (input instanceof Request) return webFetch(input, init);
  const url = String(input);
  const played = lnurlServer(url, init?.body);
  if (played !== null) return played;
  return webFetch(nearby(url), init).catch((error: Error) => {
    // In React Native's words, which the app shows; a browser says "Failed to fetch".
    throw error.name === 'AbortError' ? error : new TypeError('Network request failed');
  });
};

const WebSocketHere = class extends WebSocket {
  constructor(url: string | URL, protocols?: string | string[]) {
    super(nearby(String(url)), protocols);
  }
};
globalThis.WebSocket = WebSocketHere;

const { open } = XMLHttpRequest.prototype;
XMLHttpRequest.prototype.open = function (
  this: XMLHttpRequest,
  method: string,
  url: string | URL,
  ...rest: []
) {
  return open.call(this, method, nearby(String(url)), ...rest);
} as typeof open;
