import assert from 'node:assert/strict';
import { before, beforeEach, describe, it } from 'node:test';
import { fakeStorage } from '../test-page.mts';

const PAGE = 'http://localhost:8083';

/** What went out to the network, as the browser was asked for it. */
const asked: string[] = [];
let answer: () => Promise<Response> = async () => new Response('ok');

class PageRequest {
  open(method: string, url: string) {
    asked.push(`${method} ${url}`);
  }
}
class Socket {
  constructor(url: string) {
    asked.push(url);
  }
}

before(async () => {
  Object.assign(globalThis, {
    location: new URL(PAGE),
    localStorage: fakeStorage(),
    XMLHttpRequest: PageRequest,
    WebSocket: Socket,
    fetch: (input: string | Request) => {
      asked.push(input instanceof Request ? input.url : input);
      return answer();
    },
  });
  await import('./outside.ts');
});
beforeEach(() => {
  asked.length = 0;
  answer = async () => new Response('ok');
});

describe('the hosts the app knows, from a page', () => {
  const played: [what: string, asks: string, gets: string][] = [
    ['the computer, by its address on an emulator', 'http://10.0.2.2:8083/a', `${PAGE}/a`],
    ['the local backend, at its usual port', 'http://10.0.2.2:8082/graphql', `${PAGE}/graphql`],
    [
      'BTC Map’s list',
      'https://cdn.static.btcmap.org/api/v4/places.json',
      `${PAGE}/btcmap/places.json`,
    ],
    ['BTC Map', 'https://api.btcmap.org/v4/places/1001', `${PAGE}/btcmap/v4/places/1001`],
    ['staging', 'https://api.staging.blink.sv/graphql', `${PAGE}/graphql`],
  ];
  for (const [what, asks, gets] of played)
    it(`answers ${what} from the page's own server`, async () => {
      await fetch(asks);
      new XMLHttpRequest().open('POST', asks);
      assert.deepEqual(asked, [gets, `POST ${gets}`]);
    });

  it('opens the subscriptions of both on the page’s own server', () => {
    new WebSocket('ws://10.0.2.2:8083/graphqlws');
    new WebSocket('wss://ws.staging.blink.sv/graphql');
    assert.deepEqual(asked, ['ws://localhost:8083/graphqlws', 'ws://localhost:8083/graphqlws']);
  });

  it('leaves any other address as it is, for the browser to refuse', async () => {
    await fetch('https://ipinfo.io/json');
    await fetch(new Request('https://example.com/a'));
    assert.deepEqual(asked, ['https://ipinfo.io/json', 'https://example.com/a']);
  });

  it('fails in React Native’s words, and lets the app’s own abort through', async () => {
    answer = async () => {
      throw new TypeError('Failed to fetch');
    };
    await assert.rejects(fetch('https://ipinfo.io/json'), { message: 'Network request failed' });
    answer = async () => {
      throw new DOMException('aborted', 'AbortError');
    };
    await assert.rejects(fetch('https://ipinfo.io/json'), { name: 'AbortError' });
  });

  it('plays the server that holds a wallet’s mode: unknown until the app tells it', async () => {
    const server = 'https://staging.blink.sv/lnurlpay/02ab';
    assert.equal((await fetch(`${server}/recover`, { method: 'POST' })).status, 404);
    const told = await fetch(`${server}/mode`, { body: '{"mode":"anon"}', method: 'POST' });
    assert.deepEqual(await told.json(), { mode: 'anon' });
    const known = await fetch(`${server}/recover`, { method: 'POST' });
    assert.deepEqual(await known.json(), { mode: 'anon' });
    assert.deepEqual(asked, []);
  });
});
