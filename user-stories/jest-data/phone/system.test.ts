/*
 * What the phone's system does for the app, as the app meets it: links, the foreground, the
 * permissions, dialogs and sheets, the network, timers, and a promise nobody handles.
 */
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import type { Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runInThisContext } from 'node:vm';
import { Alert, AppState, Linking, Platform, Share } from 'react-native';
import type { Rule } from '../../adapter/network/rules.mts';
import { factoryReset, killApp, type PlayedServer, phone, setOnline } from './phone';
import {
  breakNetwork,
  installNetwork,
  installRejections,
  installTimers,
  networkQuiet,
} from './system';
import { closeServers, moment, outcome, outOfTheBox, serve, startWith } from './testing';

const android = Platform.OS === 'android';
const onTop = () => phone().running.dialogs.at(-1);
/** What Back, or a sheet's close button, does: the window goes, and whoever opened it is told. */
const close = () => phone().running.dialogs.pop()?.onDismiss?.();

beforeEach(outOfTheBox);
afterEach(closeServers);

describe('links', () => {
  it('start the app, or reach it while it runs until it stops listening', async () => {
    expect(await Linking.getInitialURL()).toBeNull();
    phone().launchLink = 'blink://start';
    expect(await Linking.getInitialURL()).toBe('blink://start');

    const heard = jest.fn();
    const listening = Linking.addEventListener('url', heard);
    for (const listener of phone().running.linkListeners) listener({ url: 'blink://later' });
    expect(heard).toHaveBeenCalledWith({ url: 'blink://later' });
    listening.remove();
    expect(phone().running.linkListeners.size).toBe(0);
  });

  it('leave for another app, which the phone keeps note of', async () => {
    expect(await Linking.canOpenURL('tel:1')).toBe(true);
    await Linking.openURL('https://example.com');
    await Linking.openSettings();
    await Linking.sendIntent('android.settings.NFC_SETTINGS');
    await startWith('react-native-permissions').openSettings();
    expect(phone().opened).toEqual([
      'https://example.com',
      'settings:',
      'intent:android.settings.NFC_SETTINGS',
      'settings:',
    ]);
  });
});

it('the app hears that it comes to the front or leaves it, until it stops listening', () => {
  const heard = jest.fn();
  const listening = AppState.addEventListener('change', heard);
  expect(AppState.currentState).toBe('active');
  phone().running.appState = 'background';
  for (const listener of phone().running.appStateListeners) listener('background');
  expect(AppState.currentState).toBe('background');
  expect(heard).toHaveBeenCalledWith('background');
  listening.remove();
  expect(phone().running.appStateListeners.size).toBe(0);
});

describe('permissions', () => {
  it('are granted until a person says otherwise, asked for or only looked up', async () => {
    const { check, request, PERMISSIONS, RESULTS } = startWith('react-native-permissions');
    const camera = PERMISSIONS.IOS.CAMERA;
    expect(await check(camera)).toBe(RESULTS.GRANTED);
    phone().permissions.set(camera, RESULTS.BLOCKED);
    expect(await request(camera)).toBe(RESULTS.BLOCKED);
    expect(await check(PERMISSIONS.ANDROID.CAMERA)).toBe(RESULTS.GRANTED);
  });

  it('refused for good, are looked up as such on an iPhone and only as refused on Android', async () => {
    const { check, PERMISSIONS, RESULTS } = startWith('react-native-permissions');
    const camera = PERMISSIONS.IOS.CAMERA;
    phone().permissions.set(camera, RESULTS.BLOCKED);
    phone().platform = 'ios';
    expect(await check(camera)).toBe(RESULTS.BLOCKED);
    phone().platform = 'android';
    expect(await check(camera)).toBe(RESULTS.DENIED);
  });

  it('read the same through React Native’s own Android dialogs', async () => {
    const { default: dialogs } = startWith(
      'react-native/Libraries/PermissionsAndroid/PermissionsAndroid',
    );
    const { PERMISSIONS, RESULTS } = dialogs;
    const { CAMERA, READ_CONTACTS, POST_NOTIFICATIONS } = PERMISSIONS;
    phone().permissions.set(CAMERA, 'denied');
    phone().permissions.set(READ_CONTACTS, 'blocked');
    expect(await dialogs.requestMultiple([CAMERA, READ_CONTACTS, POST_NOTIFICATIONS])).toEqual({
      [CAMERA]: RESULTS.DENIED,
      [READ_CONTACTS]: RESULTS.NEVER_ASK_AGAIN,
      [POST_NOTIFICATIONS]: RESULTS.GRANTED,
    });
    expect(await dialogs.check(CAMERA)).toBe(false);
    expect(await dialogs.check(POST_NOTIFICATIONS)).toBe(true);
  });
});

describe('an alert', () => {
  it('reads as the app wrote it, and hands a tap to the button', () => {
    const chosen = jest.fn();
    Alert.alert('Sure?', 'It is final', [{ text: 'Yes', onPress: chosen }, {}]);
    expect(onTop()).toMatchObject({ title: 'Sure?', message: 'It is final' });
    expect(onTop()?.buttons.map(({ text }) => text)).toEqual(['Yes', '']);
    onTop()?.buttons[0]?.onPress?.();
    expect(chosen).toHaveBeenCalledTimes(1);
  });

  it('has an OK button when the app gave none', () => {
    Alert.alert('Done', undefined, []);
    Alert.alert(undefined as unknown as string);
    expect(phone().running.dialogs).toMatchObject([
      { title: 'Done', message: '', buttons: [{ text: 'OK' }] },
      { title: '', message: '', buttons: [{ text: 'OK' }] },
    ]);
  });

  it(`${android ? 'closes by Back only when asked to be, on Android' : 'never closes without a choice, on an iPhone'}`, () => {
    Alert.alert('One', '', []);
    expect(onTop()?.cancelable).toBe(false);
    Alert.alert('Two', '', [], { cancelable: true, onDismiss: () => {} });
    expect(onTop()?.cancelable).toBe(android);
  });
});

describe('the share sheet', () => {
  it('needs something to share', () => {
    expect(() => Share.share({ title: 'only a title' } as never)).toThrow(
      'At least one of URL or message is required',
    );
  });

  if (android)
    it('answers “shared” at once and shows the message alone, on Android', async () => {
      const shared = Share.share({ message: 'hello', url: 'https://example.com' });
      expect(await shared).toMatchObject({ action: Share.sharedAction });
      expect(onTop()).toMatchObject({
        message: 'hello',
        details: [],
        buttons: [],
        cancelable: true,
      });
      close();
    });
  else {
    it('answers when it closes, and shows the link too, on an iPhone', async () => {
      const shared = Share.share({ message: 'hello', url: 'https://example.com' });
      expect(onTop()).toMatchObject({
        message: 'hello',
        details: ['https://example.com'],
        buttons: [{ text: 'Close' }],
      });
      expect(await outcome(shared)).toBe('nothing');
      phone().running.dialogs.pop()?.buttons[0]?.onPress?.();
      expect(await shared).toMatchObject({ action: Share.dismissedAction });
    });

    it('shows a link alone, and answers nothing to an app that was killed, on an iPhone', async () => {
      const shared = Share.share({ url: 'https://example.com' });
      expect(onTop()?.message).toBe('https://example.com');
      const sheet = onTop();
      killApp();
      sheet?.onDismiss?.();
      expect(await outcome(shared)).toBe('nothing');
    });
  }

  describe('of react-native-share', () => {
    const sharing = () => startWith('react-native-share').default;
    const open = async (options: object) => {
      const library = sharing();
      const call = library.open(options).catch((error: Error) => error.message);
      const sheet = onTop();
      close();
      return { sheet, answer: await call };
    };

    it('fails when closed without sharing, unless the app asked for an answer', async () => {
      expect((await open({ message: 'hello' })).answer).toBe('User did not share');
      expect((await open({ message: 'hello', failOnCancel: false })).answer).toEqual({
        success: false,
        dismissedAction: true,
        message: android ? 'CANCELED' : null,
      });
    });

    it('reads a web link whole and a file by its name', async () => {
      const read = async (options: object) => {
        const { sheet } = await open(options);
        return [sheet?.message, ...(sheet?.details ?? [])];
      };
      expect(await read({ message: 'see', url: 'https://example.com/a' })).toEqual([
        'see',
        'https://example.com/a',
      ]);
      expect(await read({ urls: ['file:///data/a.csv', 'file:///data/b.csv'] })).toEqual([
        'a.csv',
        'b.csv',
      ]);
      expect(await read({ url: 'data:text/csv;base64,YQ==', filename: 'list' })).toEqual(['list']);
      expect(await read({ url: 'data:text/csv;base64,YQ==' })).toEqual(['']);
    });

    it('answers nothing to an app that was killed', async () => {
      const call = sharing().open({ message: 'hello' });
      const sheet = onTop();
      killApp();
      sheet?.onDismiss?.();
      expect(await outcome(call)).toBe('nothing');
    });
  });
});

describe('the network', () => {
  type Seen = { method?: string; url?: string; body: string };
  const seen: Seen[] = [];
  const json = { 'Content-Type': 'application/json' };
  /** A backend on this computer that answers every request the same. */
  const backend = (status = 200, body = '{"data":1}') => {
    seen.length = 0;
    return serve(async (request, response) => {
      let sent = '';
      for await (const chunk of request) sent += chunk;
      seen.push({ method: request.method, url: request.url, body: sent });
      response.writeHead(status, json).end(body);
    });
  };
  /** A backend that takes a request and keeps it waiting. */
  const silent = async () => {
    let arrive: () => void;
    const arrived = new Promise<void>((resolve) => {
      arrive = resolve;
    });
    const left = jest.fn();
    let answer = () => {};
    const port = await serve((request, response) => {
      request.on('close', () => response.writableEnded || left());
      answer = () => void response.end('{}');
      arrive();
    });
    return { url: `http://localhost:${port}/`, arrived, left, answer: () => answer() };
  };
  const post = (url: string, body: unknown = {}, signal?: AbortSignal) =>
    fetch(url, { method: 'POST', body: JSON.stringify(body), signal });
  const refused = (call: Promise<unknown>) =>
    expect(call).rejects.toThrow(new TypeError('Network request failed'));

  it('reaches the computer it runs on, by an address, a URL or a request', async () => {
    const port = await backend();
    expect(await (await fetch(`http://localhost:${port}/a`)).json()).toEqual({ data: 1 });
    // The name an Android emulator has for the computer.
    await fetch(new URL(`http://10.0.2.2:${port}/b`));
    await fetch(new Request(`http://127.0.0.1:${port}/c`, { method: 'POST', body: 'text' }));
    expect(seen).toEqual([
      { method: 'GET', url: '/a', body: '' },
      { method: 'GET', url: '/b', body: '' },
      { method: 'POST', url: '/c', body: 'text' },
    ]);
  });

  it('refuses any other host, and keeps its name for the test to report', async () => {
    await refused(fetch('https://example.com/page'));
    expect(phone().refused).toEqual(['example.com']);
  });

  it('refuses a host the app is known to do without, and reports nothing', async () => {
    phone().unreachable.add('example.com');
    await refused(fetch('https://example.com/page'));
    expect(phone().refused).toEqual([]);
  });

  it('reaches an outside host the test allows, by its name or its ending', async () => {
    // 0.0.0.0 is this computer too, and no name the phone knows for it: an outside host to it.
    const url = `http://0.0.0.0:${await backend()}/`;
    await refused(fetch(url));
    for (const allowed of ['0.0.0.0', '.0.0']) {
      phone().reachable = ['other.example', allowed];
      expect((await fetch(url)).status).toBe(200);
    }
    phone().online = false;
    await refused(fetch(url));
    expect(seen).toHaveLength(2);
  });

  it('keeps an address a local server stands in for on this computer', async () => {
    phone().standIns = { 'https://api.example': `http://127.0.0.1:${await backend()}` };
    await fetch('https://api.example/graphql?a=1');
    expect(seen).toMatchObject([{ url: '/graphql?a=1' }]);
    expect(phone().refused).toEqual([]);
  });

  it('fails every request with the phone offline, as React Native’s fetch does', async () => {
    const port = await backend();
    phone().online = false;
    await refused(fetch(`http://localhost:${port}/`));
    expect(seen).toEqual([]);
  });

  it('fails as offline when the server drops the connection', async () => {
    const port = await serve((request) => request.socket.destroy());
    await refused(fetch(`http://localhost:${port}/`));
  });

  it('lets the app see its own abort as an abort', async () => {
    const { url, arrived } = await silent();
    const given = new AbortController();
    const call = fetch(url, { signal: given.signal });
    await arrived;
    given.abort(new Error('the app gave up'));
    await expect(call).rejects.toThrow('the app gave up');
  });

  it('never answers an app that was killed, and drops its connections', async () => {
    const { url, arrived, left } = await silent();
    const call = fetch(url);
    await arrived;
    expect(phone().running.requests.size).toBe(1);
    killApp();
    expect(await outcome(call)).toBe('nothing');
    expect(left).toHaveBeenCalled();
  });

  it('never hands an answer to an app whose phone was reset meanwhile', async () => {
    const { url, arrived, answer } = await silent();
    const call = fetch(url);
    await arrived;
    factoryReset();
    answer();
    expect(await outcome(call)).toBe('nothing');
  });

  it('keeps note of a request a server refused, with the operation it asked for', async () => {
    const port = await backend(400);
    const url = `http://localhost:${port}/graphql`;
    expect((await post(url, { operationName: 'home' })).status).toBe(400);
    await post(url, {});
    await fetch(url, { method: 'POST', body: 'no JSON' });
    await fetch(url);
    const line = `400 127.0.0.1:${port}/graphql`;
    expect(phone().failed.map((text) => text.replace('localhost', '127.0.0.1'))).toEqual([
      `${line} (home)`,
      line,
      line,
      line,
    ]);
  });

  it('writes down where each request went, when the run asks for it', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'network-log-'));
    process.env.STORY_NETWORK_LOG = join(folder, 'log');
    const port = await backend();
    try {
      await post(`http://10.0.2.2:${port}/graphql?secret=1`, { operationName: 'home' });
      await refused(fetch('https://example.com/a'));
      phone().online = false;
      await refused(fetch(`http://localhost:${port}/a`));
      const lines = readFileSync(process.env.STORY_NETWORK_LOG, 'utf8').trim().split('\n');
      const by = `debug ${Platform.OS}`;
      expect(lines).toEqual([
        `${by} http://10.0.2.2:${port}/graphql (home) -> http://127.0.0.1:${port}`,
        `${by} https://example.com/a -> no answer: not sent`,
        `${by} http://localhost:${port}/a -> no answer: the phone is offline`,
      ]);
    } finally {
      delete process.env.STORY_NETWORK_LOG;
      rmSync(folder, { recursive: true });
    }
  });

  it('is put in place once, however often it is asked for', () => {
    const inPlace = [fetch, WebSocket, setTimeout];
    installNetwork();
    installTimers();
    expect([fetch, WebSocket, setTimeout]).toEqual(inPlace);
  });

  describe('with a story’s fault on', () => {
    const only = (effect: 'refuse' | 'hold'): Rule => ({ operations: ['home'], effect });

    it('refuses what the fault names and lets the rest through', async () => {
      const url = `http://localhost:${await backend()}/graphql`;
      breakNetwork(['down'], [only('refuse')]);
      await refused(post(url, { operationName: 'home' }));
      expect((await post(url, { operationName: 'other' })).status).toBe(200);
      expect((await fetch(url)).status).toBe(200);
      expect(phone().faults.names).toEqual(['down']);
    });

    it('leaves a request it holds without an answer until the app gives up', async () => {
      const url = `http://localhost:${await backend()}/graphql`;
      breakNetwork(['slow'], [only('hold')]);
      expect(await outcome(post(url, { operationName: 'home' }))).toBe('nothing');
      const given = new AbortController();
      const call = post(url, { operationName: 'home' }, given.signal);
      await moment();
      given.abort(new Error('the app gave up'));
      await expect(call).rejects.toThrow('the app gave up');
      await expect(post(url, { operationName: 'home' }, given.signal)).rejects.toThrow(
        'the app gave up',
      );
      expect(seen).toEqual([]);
    });

    it('answers in the backend’s place what the fault says', async () => {
      const url = `http://localhost:${await backend()}/graphql`;
      breakNetwork(['said'], [{ operations: ['home'], effect: 'answer', answer: { data: 2 } }]);
      expect(await (await post(url, { operationName: 'home' })).json()).toEqual({ data: 2 });
      expect(seen).toEqual([]);
    });

    it('touches only the backend: an outside host answers as before', async () => {
      const url = `http://0.0.0.0:${await backend()}/`;
      phone().reachable = ['0.0.0.0'];
      breakNetwork(['down'], [{ effect: 'refuse' }]);
      expect((await fetch(url)).status).toBe(200);
    });
  });

  describe('at rest', () => {
    it('is once nothing was asked for a while', async () => {
      const { url, arrived, answer } = await silent();
      const call = fetch(url);
      await arrived;
      const quiet = networkQuiet();
      await moment(250);
      answer();
      await call;
      const from = Date.now();
      await quiet;
      expect(Date.now() - from).toBeGreaterThan(450);
    });

    it('is waited for so long and no longer', async () => {
      const { url, arrived } = await silent();
      void fetch(url).catch(() => {});
      await arrived;
      const now = Date.now();
      const clock = jest.spyOn(Date, 'now').mockReturnValue(now);
      const quiet = networkQuiet();
      expect(await outcome(quiet)).toBe('nothing');
      clock.mockReturnValue(now + 15_000);
      expect(await outcome(quiet)).toEqual({ answer: undefined });
      clock.mockRestore();
    });
  });

  describe('for a field the backend does not have', () => {
    const asked = { query: '{ cardHolder }' };

    it('answers itself, and asks the backend nothing', async () => {
      const url = `http://localhost:${await backend()}/graphql`;
      phone().absent = ['cardHolder'];
      const response = await post(url, asked);
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ data: null });
      expect(seen).toEqual([]);
    });

    it('asks the story proxy first whether it lets the app through', async () => {
      phone().absent = ['cardHolder'];
      phone().throughProxy = true;
      const url = `http://localhost:${await backend()}/graphql`;
      expect((await post(url, asked)).status).toBe(200);
      expect(seen).toMatchObject([{ method: 'HEAD', url: '/' }]);

      const cut = await serve((request) => request.socket.destroy());
      await refused(post(`http://localhost:${cut}/graphql`, asked));
    });
  });

  describe('with an outside server the test plays', () => {
    const SERVER = 'https://played.example/';
    const plays = (server: PlayedServer) => {
      phone().servers = { [SERVER]: jest.fn(server) };
      return phone().servers[SERVER] as jest.Mock;
    };

    it('hands it the request and the app its answer, as from that server', async () => {
      const server = plays(() => ({ status: 409, body: 'taken' }));
      const response = await post(`${SERVER}a?b=1`, { c: 2 });
      expect([response.status, await response.json(), response.url]).toEqual([
        409,
        'taken',
        `${SERVER}a?b=1`,
      ]);
      await fetch(`${SERVER}b`);
      await fetch(new Request(`${SERVER}c`, { method: 'PUT', body: 'text' }));
      expect(server.mock.calls.map(([{ method, url, body }]) => [method, url.href, body])).toEqual([
        ['POST', `${SERVER}a?b=1`, '{"c":2}'],
        ['GET', `${SERVER}b`, ''],
        ['PUT', `${SERVER}c`, 'text'],
      ]);
      expect(phone().refused).toEqual([]);
    });

    it('treats what the server does not play as any outside address', async () => {
      plays(() => null);
      await refused(fetch(`${SERVER}a`));
      expect(phone().refused).toEqual(['played.example']);
    });

    it('is not reached with the phone offline', async () => {
      const server = plays(() => ({ status: 200, body: 1 }));
      phone().online = false;
      await refused(fetch(`${SERVER}a`));
      expect(server).not.toHaveBeenCalled();
    });

    it('answers neither a killed app nor a request the app gave up', async () => {
      plays(() => ({ status: 200, body: 1 }));
      const gone = AbortSignal.abort(new Error('the app gave up'));
      await expect(fetch(`${SERVER}a`, { signal: gone })).rejects.toThrow('the app gave up');
      const call = fetch(`${SERVER}a`);
      killApp();
      expect(await outcome(call)).toBe('nothing');
    });
  });

  describe('for live updates', () => {
    /** As much of a WebSocket server as opening and closing one takes. */
    const accepting = (server: Server) =>
      server.on('upgrade', (request, socket) => {
        const key = `${request.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`;
        const accept = createHash('sha1').update(key).digest('base64');
        socket.write(
          `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`,
        );
        socket.on('data', () => socket.end());
        socket.on('error', () => {});
      });
    const live = () => serve(() => {}, accepting);
    const event = (socket: WebSocket, name: 'open' | 'error' | 'close') =>
      Promise.race([
        new Promise<void>((resolve) => socket.addEventListener(name, () => resolve())),
        moment(3000).then(() => Promise.reject(new Error(`the socket had no "${name}"`))),
      ]);

    it('connects to the backend, until the app is killed', async () => {
      const socket = new WebSocket(`ws://10.0.2.2:${await live()}/graphqlws`);
      await event(socket, 'open');
      expect(phone().running.sockets.has(socket)).toBe(true);
      const closed = event(socket, 'close');
      killApp();
      await closed;
    });

    it('cannot connect to an outside host, which is reported', async () => {
      const socket = new WebSocket('wss://example.com/graphql');
      await event(socket, 'error');
      expect(phone().refused).toEqual(['example.com']);
    });

    it('is cut when the phone goes offline, and connects again once it is back', async () => {
      const url = `ws://localhost:${await live()}/`;
      const socket = new WebSocket(url);
      await event(socket, 'open');
      setOnline(true);
      expect(socket.readyState).toBe(WebSocket.OPEN);
      const closed = event(socket, 'close');
      setOnline(false);
      await closed;
      await event(new WebSocket(url), 'error');
      setOnline(true);
      await event(new WebSocket(url), 'open');
    });

    it('is cut when nothing connects any more, and cannot connect again', async () => {
      const url = `ws://localhost:${await live()}/`;
      const socket = new WebSocket(url);
      await event(socket, 'open');
      const closed = event(socket, 'close');
      breakNetwork(['down'], [{ effect: 'refuse' }]);
      await closed;
      await event(new WebSocket(url), 'error');
      // The fault is the backend's: the address itself is one the phone may reach.
      expect(phone().refused).toEqual([]);
    });
  });
});

describe('the app’s timers', () => {
  it('run once or again and again, with what they were given', async () => {
    const [once, again] = [jest.fn(), jest.fn()];
    setTimeout(once, 1, 'a', 'b');
    const handle = setInterval(again, 5, 'c');
    await moment(60);
    clearInterval(handle);
    expect(once.mock.calls).toEqual([['a', 'b']]);
    expect(again.mock.calls.length).toBeGreaterThan(1);
    expect(again).toHaveBeenLastCalledWith('c');
  });

  it('end with the app, those that run once and those that repeat', async () => {
    const run = jest.fn();
    setTimeout(run, 5);
    setInterval(run, 5);
    killApp();
    await moment(30);
    expect(run).not.toHaveBeenCalled();
  });

  it('are what the app is about to do, until they ran or were cleared', async () => {
    const { due } = phone().running;
    const before = due.size;
    const from = Date.now();
    const handle = setTimeout(() => {}, 1000);
    expect((due.get(handle) as number) - from).toBeGreaterThanOrEqual(1000);
    clearTimeout(handle);
    setTimeout(() => {});
    expect(due.size).toBe(before + 1);
    await moment();
    expect(due.size).toBe(before);
  });
});

describe('a promise the app rejected and nobody handled', () => {
  it('leaves the app running; the phone keeps what was thrown', async () => {
    void Promise.reject(new TypeError('forgotten'));
    void Promise.reject({ code: 7 });
    await moment();
    expect(phone().uncaught).toEqual(['TypeError: forgotten', '{"code":7}']);
  });

  it('is the test runner’s to hear of again once the phone is put away', () => {
    const machine = runInThisContext('process') as NodeJS.Process;
    const before = machine.rawListeners('unhandledRejection');
    expect(before.length).toBeGreaterThan(0);
    const putAway = installRejections();
    expect(machine.rawListeners('unhandledRejection')).not.toEqual(before);
    putAway();
    expect(machine.rawListeners('unhandledRejection')).toEqual(before);
  });
});
