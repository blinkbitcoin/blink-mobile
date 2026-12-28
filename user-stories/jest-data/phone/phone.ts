import {
  appendFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Rule } from '../../adapter/network/rules.mts';

/**
 * The virtual phone: everything a phone keeps or decides that the app can observe. Every
 * fake of a native library is a view onto this one object, so what one library stores
 * another sees, and a restart of the app keeps exactly what a phone keeps.
 *
 * It lives on globalThis because an app start loads every module anew (as a phone starts a
 * new JavaScript runtime), and the phone outlives that.
 */
export type KeychainEntry = {
  readonly username: string;
  readonly password: string;
  readonly accessible?: string;
};

type Listener<T> = (event: T) => void;

export type Location = { latitude: number; longitude: number };

/**
 * Where an emulator reports itself until it is told otherwise: the Android emulator at
 * Google's campus in Mountain View, the iPhone simulator at the San Francisco coordinates its
 * custom location starts with (one whose location is set to None reports nothing: not
 * simulated). With a position to read, the app's "near me" works before a story moves the phone.
 */
const OUT_OF_THE_BOX: Record<Phone['platform'], Location> = {
  android: { latitude: 37.4219983, longitude: -122.084 },
  ios: { latitude: 37.785834, longitude: -122.406417 },
};

/** A dialog or sheet the phone itself draws over the app (React Native's Alert, the share sheet). */
export type SystemDialog = {
  title: string;
  message: string;
  /** What else it reads below its message: a share sheet's link, the name of its file. */
  details?: string[];
  buttons: { text: string; onPress?: () => void }[];
  /** Whether a person can close it without choosing: an alert on Android that allows it, any sheet. */
  cancelable: boolean;
  onDismiss?: () => void;
};

export type Phone = {
  platform: 'ios' | 'android';
  /**
   * Which build of the app is installed. A debug build is what the stories run on: its
   * JavaScript comes from Metro with the developer flag on. A release build is what a store
   * ships: the JavaScript is bundled into the app with the flag off, so all the app keeps
   * for developers and tests (the developer screen, the test links) is not in it.
   */
  build: 'debug' | 'release';
  /**
   * Whether Firebase App Check can vouch for a release build on this phone, as Play Integrity
   * does on an Android phone and App Attest on an iPhone. An emulator and a simulator have
   * neither, so there a release build is given no App Check token; a debug build shows its
   * debug token instead, which Firebase takes on any device.
   */
  attested: boolean;
  /** App storage (AsyncStorage): survives a restart, gone on a clean install. */
  storage: Map<string, string>;
  /** The keychain, by service or server name. */
  keychain: Map<string, KeychainEntry>;
  /**
   * The person's password manager on an Android phone (Google's, Bitwarden and the like),
   * which Android's Credential Manager hands a password to. An emulator out of the box has
   * none, and so has this phone until a test gives it one. It is not the app's: what it holds
   * outlives the app. An iPhone keeps such a password in the iCloud Keychain instead.
   */
  passwordManager: { present: boolean; saved: { username: string; password: string }[] };
  /** The older secure key store, by key. */
  secureKeys: Map<string, string>;
  clipboard: string;
  online: boolean;
  /**
   * What a story has broken between the app and the backend: the faults that are on, by
   * name, and their rules, which the phone's network applies to every request to a local
   * server (adapter/network/rules.mts; on an emulator the story proxy applies the same
   * ones). They are the network's, not the app's: clearing the app's data leaves them.
   */
  faults: { names: readonly string[]; rules: readonly Rule[] };
  /**
   * Whether the app's requests to the backend go through the story proxy, which then
   * applies a story's faults in the phone's place (`faults` stays empty).
   */
  throughProxy: boolean;
  /** Permissions the user answered; unanswered ones are granted, as Maestro grants them. */
  permissions: Map<string, string>;
  /**
   * The phone's fingerprint or face reader: which it has, whether the person has enrolled, and
   * what they do at each prompt to come: `confirm`, or `leave` it open for the story to close.
   * With nothing more to say they confirm. An emulator has a reader and nobody enrolled.
   */
  biometrics: {
    sensor: 'finger' | 'face' | null;
    enrolled: boolean;
    atPrompts: ('confirm' | 'leave')[];
  };
  /** The code held before the camera, looked for anew each time it looks; null is none. */
  camera: { sees: () => string | null };
  /** The photo the person picks when asked for one, and the codes in it; null picks none. */
  photo: { codes: string[] } | null;
  /**
   * The NFC reader and the card held to it: the texts written on it, or one that is damaged so
   * that its text cannot be made out. An emulator has no reader.
   */
  nfc: { present: boolean; card: { texts: string[] } | 'damaged' | null };
  /** Where a story put the phone; until one does, it is where an emulator is out of the box. */
  location: Location | null;
  /** The link the app was started with, read once by the app. */
  launchLink: string | null;
  /** Links and pages the app handed to the phone: other apps, the browser, the settings. */
  opened: string[];
  /** Hosts outside the local backend the app tried to reach, and was refused. */
  refused: string[];
  /** Requests a server answered with an error status, for a failure's message. */
  failed: string[];
  /**
   * Promises the app rejected and nobody in it handled. React Native reports one and the app
   * carries on, so the phone only keeps them, for a failure's message.
   */
  uncaught: string[];
  /** Errors the app sent to crash reporting, for a failure's message. */
  reported: string[];
  /** Outside hosts the phone may reach besides the local backend: a host, or `.suffix`. */
  reachable: string[];
  /** Outside addresses a local server answers for: the start of an address, to its stand-in. */
  standIns: Record<string, string>;
  /** Outside servers the test plays itself: the start of an address, to what answers there. */
  servers: Record<string, PlayedServer>;
  /** The folder on the computer that holds the app's files, made when first needed. */
  disk: string | null;
  /** Outside hosts the app is known to ask and to do without: refused too, but expected. */
  unreachable: Set<string>;
  /** GraphQL fields the app asks for that the backend under test does not have (absent-fields.ts). */
  absent: string[];
  /**
   * Firebase Remote Config. `console` is what the app's Firebase console sets, which a fetch
   * brings to the phone; `activated` is what a fetch brought and the phone keeps, with when
   * the last one landed (null: never). The kept part is gone with the app's data.
   */
  remoteConfig: {
    console: Record<string, string>;
    activated: Map<string, string>;
    fetchedAt: number | null;
  };
  /** What belongs to the running app and dies with it. */
  running: {
    /** Timers, requests and sockets the process holds, which end with it. */
    timers: Set<unknown>;
    /** When each timer the app set to run once falls due, until it has run or was cleared. */
    due: Map<unknown, number>;
    requests: Set<AbortController>;
    sockets: Set<{ close: () => void }>;
    /** Wallets the process has connected, over a network of their own library's. */
    wallets: Set<{ close: () => void }>;
    appState: 'active' | 'background';
    /** System dialogs over the app, the last one on top. They go when the app does. */
    dialogs: SystemDialog[];
    linkListeners: Set<Listener<{ url: string }>>;
    appStateListeners: Set<Listener<string>>;
    /**
     * The keyboard: the one text field it types into (its component, or null for none), and
     * how many times it has gone to another field or to none.
     */
    keyboard: { field: object | null; moves: number };
    /**
     * Screens the phone is moving into view or out of it: a transition that has begun and is
     * not over. Nothing is drawn, so this is all there is to see of one.
     */
    moving: Set<object>;
  };
};

const freshRunning = (): Phone['running'] => ({
  timers: new Set(),
  due: new Map(),
  requests: new Set(),
  sockets: new Set(),
  wallets: new Set(),
  appState: 'active',
  dialogs: [],
  linkListeners: new Set(),
  appStateListeners: new Set(),
  keyboard: { field: null, moves: 0 },
  moving: new Set(),
});

/** A request as an outside server gets it: the address the app asked, not where it was sent. */
export type ServerRequest = { method: string; url: URL; body: string };
/**
 * An outside server the test plays itself, where no local copy of the real one can answer:
 * its status and JSON body for a request, or null for one it does not play, which then goes
 * the way it would without it.
 */
export type PlayedServer = (request: ServerRequest) => { status: number; body: unknown } | null;

const freshPhone = (): Phone => ({
  platform: 'ios',
  build: 'debug',
  attested: false,
  storage: new Map(),
  keychain: new Map(),
  passwordManager: { present: false, saved: [] },
  secureKeys: new Map(),
  clipboard: '',
  online: true,
  faults: { names: [], rules: [] },
  throughProxy: false,
  permissions: new Map(),
  biometrics: { sensor: 'finger', enrolled: false, atPrompts: [] },
  camera: { sees: () => null },
  photo: null,
  nfc: { present: false, card: null },
  location: null,
  launchLink: null,
  opened: [],
  refused: [],
  failed: [],
  uncaught: [],
  reported: [],
  unreachable: new Set(),
  absent: [],
  reachable: [],
  standIns: {},
  servers: {},
  disk: null,
  remoteConfig: { console: {}, activated: new Map(), fetchedAt: null },
  running: freshRunning(),
});

type Global = { __virtualPhone?: Phone };

export const phone = (): Phone => {
  const holder = globalThis as Global;
  holder.__virtualPhone ??= freshPhone();
  return holder.__virtualPhone;
};

/** Where the phone is: where a story put it, or else where an emulator starts out. */
export const whereabouts = (): Location => phone().location ?? OUT_OF_THE_BOX[phone().platform];

/** A phone out of the box: nothing installed, nothing stored. */
export const factoryReset = (): void => {
  const old = (globalThis as Global).__virtualPhone?.disk;
  if (old) rmSync(old, { recursive: true, force: true });
  (globalThis as Global).__virtualPhone = freshPhone();
};

/** Where a path the app names is kept on the computer: inside this phone's own folder. */
export const diskPath = (appPath: string): string => {
  const state = phone();
  state.disk ??= mkdtempSync(join(tmpdir(), 'virtual-phone-'));
  return join(state.disk, appPath);
};

/** The app's process is gone: its listeners with it, its storage not. */
export const killApp = (): void => {
  const dead = phone().running;
  phone().running = freshRunning();
  // Set by installTimers (system.ts), which setup.ts runs before any app starts.
  const { __phoneTimers: real } = globalThis as unknown as {
    __phoneTimers: { clear: (handle: unknown) => void };
  };
  for (const handle of dead.timers) real.clear(handle);
  for (const request of dead.requests) request.abort();
  for (const open of [...dead.sockets, ...dead.wallets]) open.close();
};

/** The phone loses its connection, and with it what was connected, or gets it back. */
export const setOnline = (online: boolean): void => {
  phone().online = online;
  if (!online) for (const socket of phone().running.sockets) socket.close();
};

/**
 * Whether the process that loaded a fake is still the one running. A killed process never
 * gets an answer: `new Promise(() => {})` is what its pending calls amount to.
 */
export const processOf = () => {
  const born = phone().running;
  return { alive: () => phone().running === born };
};

export const never = <T>(): Promise<T> => new Promise<T>(() => {});

/**
 * A native library's methods as the process that loaded it sees them: once that process is
 * killed, what is left of it in memory calls nothing and changes nothing.
 */
export const whileAlive = <T extends object>(members: T): T => {
  const process = processOf();
  const held = Object.entries(members).map(([name, member]) => [
    name,
    typeof member === 'function'
      ? (...args: unknown[]) => (process.alive() ? member(...args) : never())
      : member,
  ]);
  return Object.fromEntries(held) as T;
};

/**
 * A fake that fails loudly on anything it does not simulate. A member nobody wrote must
 * never answer: a silent `undefined` is how a simulation drifts from the phone unnoticed.
 */
export const strict = <T extends object>(library: string, members: T): T =>
  new Proxy(members, {
    get: (target, name, receiver) => {
      if (typeof name !== 'string' || name in target) return Reflect.get(target, name, receiver);
      if (name === 'then' || name === '$$typeof' || name === 'default') return undefined;
      throw new Error(`virtual phone: ${library}.${name} is not simulated`);
    },
  });

/**
 * The recovery phrase a new wallet on this phone gets. A phone makes a new one every time; a
 * run that keeps its wallets (STORY_WALLET_DIR names where) gives every new wallet of one
 * worker the same phrase, so a whole run makes a wallet per worker on the wallet's network
 * and not one per story. The phrase is made by the app's own generator the first time.
 */
export const walletPhrase = (fresh: () => string): string => {
  const kept = process.env.STORY_WALLET_DIR;
  if (!kept) return fresh();
  const worker = process.env.JEST_WORKER_ID ?? '1';
  const file = join(kept, `wallet-${worker}.phrase`);
  if (!existsSync(file)) {
    mkdirSync(kept, { recursive: true });
    writeFileSync(file, `${fresh()}\n`, { mode: 0o600 });
  }
  appendFileSync(join(kept, 'used.log'), `${new Date().toISOString()} worker ${worker}\n`);
  return readFileSync(file, 'utf8').trim();
};
