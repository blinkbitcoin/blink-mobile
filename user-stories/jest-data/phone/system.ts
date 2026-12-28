// What the phone's system does for the app: links, foreground and background, permissions,
// the network, and what the JavaScript engine does with a promise nobody handles.
import { appendFileSync } from 'node:fs';
import { runInThisContext } from 'node:vm';
import {
  cutsConnections,
  operationOf,
  QUIET_LIMIT_MS,
  QUIET_MS,
  type Rule,
  ruleOn,
} from '../../adapter/network/rules.mts';
import { answerForAbsent } from './absent-fields';
import { never, phone, strict } from './phone';

export const linking = strict('Linking', {
  getInitialURL: async () => phone().launchLink,
  addEventListener: (_type: 'url', listener: (event: { url: string }) => void) => {
    const { linkListeners } = phone().running;
    linkListeners.add(listener);
    return { remove: () => void linkListeners.delete(listener) };
  },
  // Another app, the browser or the dialer takes it; the app only learns that it went.
  openURL: async (url: string) => void phone().opened.push(url),
  canOpenURL: async () => true,
  openSettings: async () => void phone().opened.push('settings:'),
  sendIntent: async (action: string) => void phone().opened.push(`intent:${action}`),
});

export const appState = strict('AppState', {
  get currentState() {
    return phone().running.appState;
  },
  isAvailable: true,
  addEventListener: (_type: string, listener: (state: string) => void) => {
    const { appStateListeners } = phone().running;
    appStateListeners.add(listener);
    return { remove: () => void appStateListeners.delete(listener) };
  },
});

const RESULTS = {
  UNAVAILABLE: 'unavailable',
  BLOCKED: 'blocked',
  DENIED: 'denied',
  GRANTED: 'granted',
  LIMITED: 'limited',
} as const;

const names = (platform: string) =>
  new Proxy({}, { get: (_target, name) => `${platform}.permission.${String(name)}` });

const answer = async (permission: string) => phone().permissions.get(permission) ?? RESULTS.GRANTED;
/**
 * Looked up and not asked for, a permission refused for good reads as blocked on an iPhone and
 * as no more than denied on Android, which only says "never ask again" to a request.
 */
const lookedUp = async (permission: string) => {
  const answered = await answer(permission);
  return answered === RESULTS.BLOCKED && phone().platform === 'android' ? RESULTS.DENIED : answered;
};

export const permissions = strict('react-native-permissions', {
  __esModule: true,
  RESULTS,
  PERMISSIONS: { ANDROID: names('android'), IOS: names('ios') },
  check: lookedUp,
  request: answer,
  openSettings: async () => void phone().opened.push('settings:'),
});

/**
 * The network as the app meets it: requests that go out, or fail the way React Native's
 * fetch fails with no connection, a TypeError reading "Network request failed".
 *
 * Sealed: the app reaches the local backend and nothing else. A request to any other host
 * fails as an unreachable host does, and is kept for the test to report.
 */
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '10.0.2.2']);
const NO_CONNECTION = 'Network request failed';

type Holder = {
  fetch: typeof fetch;
  WebSocket: typeof WebSocket;
  setTimeout: typeof setTimeout;
  setInterval: typeof setInterval;
  clearTimeout: typeof clearTimeout;
  __phoneFetch?: typeof fetch;
  __phoneTimers?: { setTimeout: typeof setTimeout; clear: (handle: unknown) => void };
};

/**
 * A run may keep every address the app asked for and where the request went, one line each,
 * in the file STORY_NETWORK_LOG names: the proof that nothing left the computer.
 */
const noted = (asked: string, went: string, what: string): void => {
  const file = process.env.STORY_NETWORK_LOG;
  if (file)
    appendFileSync(
      file,
      `${phone().build} ${phone().platform} ${asked.split('?')[0]}${what} -> ${went}\n`,
    );
};

/** Where a request really goes, or null when the phone cannot reach it. */
const route = (address: string, what = ''): URL | null => {
  const url = routed(address);
  noted(
    address,
    url ? url.origin : phone().online ? 'no answer: not sent' : 'no answer: the phone is offline',
    what,
  );
  return url;
};

const routed = (address: string): URL | null => {
  // An address a local server stands in for never leaves the computer.
  const stood = Object.entries(phone().standIns).find(([start]) => address.startsWith(start));
  const url = new URL(stood ? stood[1] + address.slice(stood[0].length) : address);
  if (!LOCAL_HOSTS.has(url.hostname)) {
    const allowed = phone().reachable.some((host) =>
      host.startsWith('.') ? url.hostname.endsWith(host) : url.hostname === host,
    );
    if (allowed) return phone().online ? url : null;
    if (!phone().unreachable.has(url.hostname)) phone().refused.push(url.host);
    return null;
  }
  if (!phone().online) return null;
  // An Android emulator reaches the computer it runs on as 10.0.2.2.
  if (url.hostname === '10.0.2.2') url.hostname = '127.0.0.1';
  return url;
};

/**
 * What a story breaks between the app and the backend from now on (phone().faults). When
 * nothing connects any more, the connections that were open go too, as they do when a
 * server goes down.
 */
export const breakNetwork = (names: readonly string[], rules: readonly Rule[]): void => {
  phone().faults = { names, rules };
  if (cutsConnections(rules)) for (const socket of phone().running.sockets) socket.close();
};

/**
 * Resolves once the app has no request on its way and has had none for a while, or at the
 * latest after the limit: when a fault may come on (adapter/network/rules.mts, QUIET_MS; the
 * story proxy waits the same way for an app on an emulator).
 */
export const networkQuiet = async (): Promise<void> => {
  const until = Date.now() + QUIET_LIMIT_MS;
  let busy = Date.now();
  while (Date.now() < until) {
    if (phone().running.requests.size > 0) busy = Date.now();
    else if (Date.now() - busy >= QUIET_MS) return;
    await new Promise((resolve) => host().setTimeout(resolve, 20));
  }
};

/** What the faults that are on do to a request for a local server, which is the backend. */
const faultOn = (url: URL, body: unknown) =>
  LOCAL_HOSTS.has(url.hostname)
    ? ruleOn(phone().faults.rules, operationOf(typeof body === 'string' ? body : ''))
    : null;

/** A request no answer comes to: it ends only when the app gives it up. */
const held = (signal?: AbortSignal | null): Promise<Response> =>
  new Promise((_resolve, reject) => {
    if (signal?.aborted) reject(signal.reason);
    signal?.addEventListener('abort', () => reject(signal.reason));
  });

/**
 * The computer's own fetch and timers, for the test itself: never the app's. They are kept
 * when the phone's take their place (installNetwork, installTimers), before any app starts.
 */
export const host = () => {
  const { __phoneFetch, __phoneTimers } = globalThis as unknown as Required<Holder>;
  return { fetch: __phoneFetch, setTimeout: __phoneTimers.setTimeout };
};

/**
 * React Native's Alert: a dialog the phone draws over the app, until one of its buttons is
 * tapped. With no buttons given it has one, "OK". Only Android has a dialog that Back or a
 * tap outside can close, and only when it was asked to be.
 */
export const alert = strict('Alert', {
  alert: (
    title?: string,
    message?: string,
    buttons?: { text?: string; onPress?: () => void }[],
    options?: { cancelable?: boolean; onDismiss?: () => void },
  ) => {
    const given = buttons && buttons.length > 0 ? buttons : [{ text: 'OK' }];
    phone().running.dialogs.push({
      title: title ?? '',
      message: message ?? '',
      buttons: given.map((button) => ({ text: button.text ?? '', onPress: button.onPress })),
      cancelable: phone().platform === 'android' && options?.cancelable === true,
      onDismiss: options?.onDismiss,
    });
  },
});

/**
 * The share sheet: the phone's own window over the app, reading what is to be shared. Nobody
 * picks an app to share with on the virtual phone, so it stays up until it is closed (Back on
 * Android, its close button on an iPhone), and nothing was shared.
 */
const openShareSheet = (reads: (string | undefined)[], closed: () => void): void => {
  const close = { text: 'Close', onPress: closed };
  const [message = '', ...details] = reads.filter((text): text is string => Boolean(text));
  phone().running.dialogs.push({
    title: '',
    message,
    details,
    buttons: phone().platform === 'ios' ? [close] : [],
    cancelable: true,
    onDismiss: closed,
  });
};

/**
 * React Native's Share. Android answers "shared" as soon as the sheet is up, whatever the
 * person then does, and shows the message alone; an iPhone answers when the sheet closes.
 */
export const share = strict('Share', {
  sharedAction: 'sharedAction',
  dismissedAction: 'dismissedAction',
  share: (content: { title?: string; message?: string; url?: string }, _options?: object) => {
    if (typeof content?.message !== 'string' && typeof content?.url !== 'string')
      throw new Error('Invariant Violation: At least one of URL or message is required');
    const run = phone().running;
    return new Promise<{ action: string; activityType: null }>((resolve) => {
      if (phone().platform === 'android') {
        openShareSheet([content.message], () => {});
        resolve({ action: 'sharedAction', activityType: null });
        return;
      }
      openShareSheet([content.message, content.url], () => {
        if (phone().running === run) resolve({ action: 'dismissedAction', activityType: null });
      });
    });
  },
});

type SharedFile = {
  message?: string;
  url?: string;
  urls?: string[];
  filename?: string;
  failOnCancel?: boolean;
};

/** What the sheet reads of a link or a file: a web link whole, a file by its name. */
const sharedName = (url: string, filename?: string): string => {
  if (/^https?:/i.test(url)) return url;
  return filename ?? (url.startsWith('data:') ? '' : url.slice(url.lastIndexOf('/') + 1));
};

/**
 * react-native-share: the same sheet, for a message with a file or a link. It answers when
 * the sheet closes: closed without sharing is an error, unless the app asked for an answer
 * instead (failOnCancel: false).
 */
const sharing = strict('react-native-share', {
  open: (options: SharedFile) => {
    const run = phone().running;
    const links = options.urls ?? (options.url ? [options.url] : []);
    return new Promise<{ success: boolean; dismissedAction: boolean; message: string | null }>(
      (resolve, reject) => {
        openShareSheet(
          [options.message, ...links.map((url) => sharedName(url, options.filename))],
          () => {
            if (phone().running !== run) return;
            if (options.failOnCancel ?? true) reject(new Error('User did not share'));
            else
              resolve({
                success: false,
                dismissedAction: true,
                message: phone().platform === 'android' ? 'CANCELED' : null,
              });
          },
        );
      },
    );
  },
});
export const shareLibrary = { __esModule: true, default: sharing };

/** Which GraphQL operation a request body asks for, for a failure's message. */
const asking = (body: unknown): string => {
  if (typeof body !== 'string') return '';
  try {
    const { operationName } = JSON.parse(body) as { operationName?: string };
    return operationName ? ` (${operationName})` : '';
  } catch {
    return '';
  }
};

/** What an outside server the test plays itself answers, or null when none plays this request. */
const playedAnswer = async (
  address: string,
  sent: Request | null,
  init: RequestInit | undefined,
): Promise<Response | null> => {
  const server = Object.entries(phone().servers).find(([start]) => address.startsWith(start))?.[1];
  if (!server) return null;
  const answer = server({
    method: (init?.method ?? sent?.method ?? 'GET').toUpperCase(),
    url: new URL(address),
    body: typeof init?.body === 'string' ? init.body : sent ? await sent.clone().text() : '',
  });
  if (!answer) return null;
  const response = new Response(JSON.stringify(answer.body), {
    status: answer.status,
    headers: { 'content-type': 'application/json' },
  });
  // A response says where it came from, and a caller may read that.
  Object.defineProperty(response, 'url', { value: address });
  return response;
};

export const installNetwork = (): void => {
  const holder = globalThis as unknown as Holder;
  if (holder.__phoneFetch) return;
  const real = holder.fetch;
  holder.__phoneFetch = real;
  holder.fetch = async (target: string | URL | Request, init?: RequestInit) => {
    const run = phone().running;
    const asked = typeof target === 'string' || target instanceof URL ? String(target) : target.url;
    const sent = typeof target === 'string' || target instanceof URL ? null : target;
    const played = phone().online ? await playedAnswer(asked, sent, init) : null;
    if (played) {
      noted(asked, 'played by the test', asking(init?.body));
      if (phone().running !== run) return never<Response>();
      if (init?.signal?.aborted) throw init.signal.reason;
      return played;
    }
    const url = route(asked, asking(init?.body));
    if (!url) throw new TypeError(NO_CONNECTION);
    const fault = faultOn(url, init?.body);
    if (fault?.effect === 'refuse') throw new TypeError(NO_CONNECTION);
    if (fault?.effect === 'hold') return held(init?.signal);
    if (fault?.effect === 'answer') {
      noted(asked, 'answered by a network fault', asking(init?.body));
      return new Response(JSON.stringify(fault.answer), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    const ended = new AbortController();
    run.requests.add(ended);
    const signals = [ended.signal, ...(init?.signal ? [init.signal] : [])];
    try {
      const request =
        typeof target === 'string' || target instanceof URL
          ? url.href
          : new Request(url.href, target);
      // What the backend under test does not have is asked of nobody (absent-fields.ts).
      const answer = answerForAbsent(init?.body, phone().absent);
      if (answer !== null) {
        // The answer stands in for the backend's, so it needs a backend that can be reached.
        // The phone's own faults were applied above; behind the story proxy only the proxy
        // knows, so it is asked: a connection it refuses fails this request as any other.
        if (phone().throughProxy)
          await real(url.origin, { method: 'HEAD', signal: AbortSignal.any(signals) });
        return new Response(JSON.stringify(answer), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      const response = await real(request, { ...init, signal: AbortSignal.any(signals) });
      if (phone().running !== run) return await never<Response>();
      if (response.status >= 400)
        phone().failed.push(`${response.status} ${url.host}${url.pathname}${asking(init?.body)}`);
      return response;
    } catch (error) {
      if (phone().running !== run) return never<Response>();
      // The app's own abort is the app's to see; anything else is the connection failing.
      if (init?.signal?.aborted) throw error;
      throw new TypeError(NO_CONNECTION);
    } finally {
      run.requests.delete(ended);
    }
  };

  const RealSocket = holder.WebSocket;
  // A refused connection: nothing listens on the discard port, so the socket errors as one
  // to an unreachable server does.
  const NOWHERE = 'ws://127.0.0.1:9';
  holder.WebSocket = class PhoneSocket extends RealSocket {
    constructor(address: string | URL, protocols?: string | string[]) {
      const url = route(String(address));
      const cut =
        url !== null && LOCAL_HOSTS.has(url.hostname) && cutsConnections(phone().faults.rules);
      super(url && !cut ? url.href : NOWHERE, protocols);
      phone().running.sockets.add(this);
    }
  };
};

/** The app's timers end with its process, as a killed app's do. */
export const installTimers = (): void => {
  const holder = globalThis as unknown as Holder;
  if (holder.__phoneTimers) return;
  const realTimeout = holder.setTimeout;
  const realInterval = holder.setInterval;
  holder.__phoneTimers = {
    setTimeout: realTimeout,
    clear: (handle) => clearTimeout(handle as never),
  };
  const tracked = (real: typeof setTimeout, once: boolean) =>
    ((callback: (...args: unknown[]) => void, ms?: number, ...args: unknown[]) => {
      const run = phone().running;
      const handle: unknown = real(
        (...given: unknown[]) => {
          if (once) run.timers.delete(handle);
          run.due.delete(handle);
          callback(...given);
        },
        ms,
        ...args,
      );
      run.timers.add(handle);
      // What the app has timed is what it is about to do: a story's key waits for the next of it.
      if (once) run.due.set(handle, Date.now() + (Number(ms) || 0));
      return handle;
    }) as unknown as typeof setTimeout;
  holder.setTimeout = tracked(realTimeout, true);
  holder.setInterval = tracked(
    realInterval as unknown as typeof setTimeout,
    false,
  ) as unknown as typeof setInterval;
  // A timer the app cleared is no longer due.
  const realClear = holder.clearTimeout;
  holder.clearTimeout = ((handle?: unknown) => {
    phone().running.due.delete(handle);
    realClear(handle as never);
  }) as typeof clearTimeout;
};

/**
 * A promise the app rejected and nobody in it handles. React Native reports one and carries
 * on (Libraries/promiseRejectionTrackingOptions.js: `handleException(error, false)`, not
 * fatal, in a debug build; a store build does not even look), so the app stays as it is and
 * the phone keeps the report. Jest would fail the test that happened to run for it, which is
 * not what a phone does: its listeners step aside while the phone's is in place.
 *
 * The listener is on the computer's own process: the `process` a test file sees is Jest's
 * copy, which is never told of a rejection. Returns what puts Jest's listeners back.
 */
export const installRejections = (): (() => void) => {
  const machine = runInThisContext('process') as NodeJS.Process;
  const theirs = machine.rawListeners('unhandledRejection');
  const report = (reason: unknown): void => {
    // An error reads as its name and message; anything else thrown, as what it holds.
    const text = String(reason);
    phone().uncaught.push(text === '[object Object]' ? JSON.stringify(reason) : text);
  };
  machine.removeAllListeners('unhandledRejection');
  machine.on('unhandledRejection', report);
  return () => {
    machine.removeListener('unhandledRejection', report);
    for (const listener of theirs)
      machine.on('unhandledRejection', listener as (...args: unknown[]) => void);
  };
};

// Android's own permission dialogs, answered from the same list as react-native-permissions.
const ANDROID_RESULTS = {
  GRANTED: 'granted',
  DENIED: 'denied',
  NEVER_ASK_AGAIN: 'never_ask_again',
} as const;
const androidAnswer = async (permission: string) => {
  const answered = phone().permissions.get(permission) ?? RESULTS.GRANTED;
  if (answered === RESULTS.GRANTED) return ANDROID_RESULTS.GRANTED;
  return answered === RESULTS.BLOCKED ? ANDROID_RESULTS.NEVER_ASK_AGAIN : ANDROID_RESULTS.DENIED;
};

export const permissionsAndroid = strict('PermissionsAndroid', {
  RESULTS: ANDROID_RESULTS,
  PERMISSIONS: new Proxy({}, { get: (_target, name) => `android.permission.${String(name)}` }),
  check: async (permission: string) =>
    (await androidAnswer(permission)) === ANDROID_RESULTS.GRANTED,
  request: androidAnswer,
  requestMultiple: async (wanted: string[]) =>
    Object.fromEntries(
      await Promise.all(wanted.map(async (name) => [name, await androidAnswer(name)])),
    ),
});
