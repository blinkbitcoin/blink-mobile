/*
 * The virtual phone itself: what outlives a start of the app, what dies with it, and that
 * nothing it does not simulate ever answers.
 */
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Platform } from 'react-native';
import {
  diskPath,
  factoryReset,
  killApp,
  never,
  phone,
  processOf,
  strict,
  walletPhrase,
  whereabouts,
} from './phone';
import { outcome, outOfTheBox } from './testing';

beforeEach(outOfTheBox);
afterAll(factoryReset);

describe('a phone', () => {
  it('is there before anything was done to it, with nothing on it', () => {
    delete (globalThis as { __virtualPhone?: unknown }).__virtualPhone;
    expect(phone()).toMatchObject({ clipboard: '', online: true, launchLink: null, opened: [] });
    expect(phone().storage.size).toBe(0);
  });

  it('is one and the same to every start of the app', () => {
    phone().clipboard = 'kept';
    jest.resetModules();
    expect(jest.requireActual<typeof import('./phone')>('./phone').phone()).toBe(phone());
  });

  it('forgets everything, its files too, when it is reset', () => {
    phone().storage.set('key', 'value');
    const file = diskPath('/data/file');
    const folder = join(file, '..', '..');
    expect(existsSync(folder)).toBe(true);
    factoryReset();
    expect(phone().storage.size).toBe(0);
    expect(existsSync(folder)).toBe(false);
  });

  it('keeps a file of the app inside a folder of its own, wherever the app says it is', () => {
    const [first, second] = [diskPath('/one'), diskPath('/two')];
    expect(first.startsWith(tmpdir())).toBe(true);
    expect(join(first, '..')).toBe(join(second, '..'));
  });

  it(`says it is where the ${Platform.OS} emulator starts out, until a story moves it`, () => {
    const start =
      Platform.OS === 'android'
        ? { latitude: 37.4219983, longitude: -122.084 }
        : { latitude: 37.785834, longitude: -122.406417 };
    expect(whereabouts()).toEqual(start);
    phone().location = { latitude: 13.49, longitude: -89.43 };
    expect(whereabouts()).toEqual({ latitude: 13.49, longitude: -89.43 });
  });
});

describe('an app that is killed', () => {
  it('takes its listeners, requests and sockets with it, and leaves what it stored', () => {
    const request = new AbortController();
    const close = jest.fn();
    phone().storage.set('key', 'value');
    phone().running.requests.add(request);
    phone().running.sockets.add({ close });
    phone().running.linkListeners.add(() => {});
    phone().running.appState = 'background';

    killApp();

    expect(request.signal.aborted).toBe(true);
    expect(close).toHaveBeenCalledTimes(1);
    expect(phone().running.linkListeners.size).toBe(0);
    expect(phone().running.appState).toBe('active');
    expect(phone().storage.get('key')).toBe('value');
  });

  it('never runs what it had timed', async () => {
    const run = jest.fn();
    setTimeout(run, 1);
    setInterval(run, 1);
    killApp();
    await outcome(never());
    expect(run).not.toHaveBeenCalled();
  });

  it('is told apart from the one running now', () => {
    const app = processOf();
    expect(app.alive()).toBe(true);
    killApp();
    expect(app.alive()).toBe(false);
    expect(processOf().alive()).toBe(true);
  });

  it('gets no answer to a call', async () => {
    expect(await outcome(never())).toBe('nothing');
  });
});

describe('a library that is not simulated in full', () => {
  const library = strict('a-library', { known: 1, nothing: undefined });

  it('answers what is simulated, also when the answer is nothing', () => {
    expect(library.known).toBe(1);
    expect(library.nothing).toBeUndefined();
  });

  it('fails by name on anything else', () => {
    expect(() => (library as Record<string, unknown>).other).toThrow(
      'virtual phone: a-library.other is not simulated',
    );
  });

  it('can still be awaited, imported and looked at by React', () => {
    const asked = library as Record<PropertyKey, unknown>;
    for (const name of ['then', '$$typeof', 'default', Symbol.iterator])
      expect(asked[name]).toBeUndefined();
  });
});

describe('the recovery phrase of a new wallet', () => {
  const { STORY_WALLET_DIR, JEST_WORKER_ID } = process.env;
  const restore = (name: string, value: string | undefined) => {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  };
  afterEach(() => {
    restore('STORY_WALLET_DIR', STORY_WALLET_DIR);
    restore('JEST_WORKER_ID', JEST_WORKER_ID);
  });
  const made: string[] = [];
  const folder = () => {
    made.push(mkdtempSync(join(tmpdir(), 'wallets-')));
    return join(made.at(-1) as string, 'kept');
  };
  afterAll(() => {
    for (const path of made) rmSync(path, { recursive: true });
  });

  it('is a new one each time, unless the run keeps its wallets', () => {
    delete process.env.STORY_WALLET_DIR;
    const fresh = jest.fn().mockReturnValueOnce('one').mockReturnValueOnce('two');
    expect([walletPhrase(fresh), walletPhrase(fresh)]).toEqual(['one', 'two']);
  });

  it('is made once per worker in a run that keeps them, in a file only its owner reads', () => {
    process.env.STORY_WALLET_DIR = folder();
    process.env.JEST_WORKER_ID = '3';
    const fresh = jest.fn(() => 'the first phrase');
    expect([walletPhrase(fresh), walletPhrase(fresh)]).toEqual([
      'the first phrase',
      'the first phrase',
    ]);
    expect(fresh).toHaveBeenCalledTimes(1);

    const kept = process.env.STORY_WALLET_DIR;
    expect(readdirSync(kept).sort()).toEqual(['used.log', 'wallet-3.phrase']);
    expect(statSync(join(kept, 'wallet-3.phrase')).mode & 0o777).toBe(0o600);
    const used = readFileSync(join(kept, 'used.log'), 'utf8');
    expect(used.trim().split('\n')).toHaveLength(2);
    expect(used).not.toContain('phrase');

    process.env.JEST_WORKER_ID = '4';
    expect(walletPhrase(() => 'another')).toBe('another');
  });

  it('is the first worker’s when nothing says which worker this is', () => {
    process.env.STORY_WALLET_DIR = folder();
    delete process.env.JEST_WORKER_ID;
    walletPhrase(() => 'phrase');
    writeFileSync(join(process.env.STORY_WALLET_DIR, 'wallet-1.phrase'), 'kept before\n');
    expect(walletPhrase(() => 'phrase')).toBe('kept before');
  });
});
