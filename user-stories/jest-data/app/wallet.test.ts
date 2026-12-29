/*
 * The wallet library's two builds, held to each other: the app speaks the phone package's
 * shapes, whose real enums and classes are used here, and the build for a computer speaks its
 * own. That build is a stand-in of a few lines with a type file of its own, so nothing here
 * makes a wallet or reaches a network: what it was asked and what it answers are the test's.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { breakNetwork, diskPath, phone } from '@blinkbitcoin/story-contract/jest';
import { factoryReset, killApp } from '@blinkbitcoin/story-contract/jest/testing';

const TYPES = `
/** The wallet's settings. */
export interface Config {
    apiKey?: string;
    /** Where the coins are. */
    network: Network;
    maxDepositClaimFee?: Fee;
    [setting: string]: unknown;
}

export interface ConnectRequest {
    config: Config;
    seed: Seed;
    storageDir: string;
}

export interface LogEntry {
    line: string;
    level: string;
}

export interface TokenMetadata {
    identifier: string;
    maxSupply: bigint;
    extraMetadata?: number[];
}

export interface TokenBalance {
    balance: bigint;
    tokenMetadata: TokenMetadata;
}

export interface GetInfoResponse {
    identityPubkey: string;
    balanceSats: number;
    tokenBalances: Map<string, TokenBalance>;
    lastSyncedAt?: number;
}

export interface DepositInfo {
    txid: string;
    vout: number;
    amountSats: number;
}

export interface BitcoinAddressDetails {
    address: string;
    network: Network;
}

export interface Bytes {
    bytes: number[];
}

export interface Everything {
    amount: number;
    fee: bigint;
    network: Network | null;
    weather: Weather;
    deposits: DepositInfo[];
    names: Map<string, number>;
    input: InputType;
    details: BitcoinAddressDetails;
}

export type Network = "mainnet" | "regtest";

export type Weather =
    | "sunny"
    | "wet";

export type Fee = { type: "fixed"; amount: number } | { type: "rate"; satPerVbyte: number };

export type Seed = { type: "mnemonic"; mnemonic: string; passphrase?: string } | ({ type: "entropy" } & number[]);

export type InputType = ({ type: "bitcoinAddress" } & BitcoinAddressDetails) | { type: "nothing" };

export type SdkEvent = { type: "synced" } | { type: "newDeposits"; newDeposits: DepositInfo[] } | { type: "eclipse"; depth: number };

export type Shares = { type: "even"; targetAmounts: number[] };

export class BreezSdk {
    free(): void;
    addEventListener(listener: EventListener): Promise<string>;
    disconnect(): Promise<void>;
    getInfo(request: GetInfoRequest): Promise<GetInfoResponse>;
    parse(input: string): Promise<InputType>;
    tell(all: Everything, note?: string): Promise<Everything>;
    shares(): Promise<Shares>;
    promised(): Promise<string>;
}

export class ExternalBreezSignerHandle {
    free(): void;
}

export class ExternalSparkSignerHandle {
    getIdentityPublicKey(): Promise<Bytes>;
}

export function defaultConfig(network: Network): Config;

export function defaultExternalSigners(mnemonic: string, passphrase: string | null | undefined, network: Network): ExternalSigners;

export function getSparkStatus(): Promise<{ status: Weather }>;
`;

const CODE = `
const asked = [];
const answers = {};
const answer = (name) => (...given) => {
  asked.push([name, ...given]);
  return answers[name] ? answers[name](...given) : undefined;
};
const later = (name) => async (...given) => answer(name)(...given);
module.exports = {
  asked,
  answers,
  connect: later('connect'),
  defaultConfig: answer('defaultConfig'),
  defaultExternalSigners: answer('defaultExternalSigners'),
  initLogging: later('initLogging'),
  getSparkStatus: later('getSparkStatus'),
  sdk: {
    free: answer('free'),
    addEventListener: later('addEventListener'),
    disconnect: later('disconnect'),
    getInfo: later('getInfo'),
    parse: later('parse'),
    tell: later('tell'),
    shares: later('shares'),
  },
};
`;

// biome-ignore lint/suspicious/noExplicitAny: what the app gets is made of two type files at run time
type Untyped = any;
type Computer = {
  asked: unknown[][];
  answers: Record<string, (...given: Untyped[]) => unknown>;
  sdk: Record<string, (...given: Untyped[]) => unknown>;
};

// Inside the checkout, where Jest finds what it compiles a module with.
const cache = join(__dirname, '..', '..', '.cache');
mkdirSync(cache, { recursive: true });
const folder = mkdtempSync(join(cache, 'computer-build-'));
const entry = join(folder, 'index.js');
afterAll(() => rmSync(folder, { recursive: true, force: true }));

/** An app that starts: it loads the library anew, and the computer build with it. */
const appStarts = (types = TYPES) => {
  writeFileSync(entry, CODE);
  writeFileSync(join(folder, 'breez_sdk_spark_wasm.d.ts'), types);
  let computer = null as unknown as Computer;
  let library = null as Untyped;
  jest.isolateModules(() => {
    computer = jest.requireActual(entry);
    library = jest.requireActual('./wallet').wallet(entry);
  });
  computer.answers.connect = () => computer.sdk;
  const asked = (name: string) => computer.asked.filter(([which]) => which === name);
  return { computer, library, asked };
};
const request = (library: Untyped) => ({
  config: { network: library.Network.Regtest },
  seed: library.Seed.Mnemonic.new({ mnemonic: 'abandon ability', passphrase: undefined }),
  storageDir: '/data/wallet',
});
const connected = async (types?: string) => {
  const app = appStarts(types);
  return { ...app, sdk: await app.library.connect(request(app.library)) };
};
/** Whether a call is still waiting for its answer after all there is to do has been done. */
const isPending = async (call: Promise<unknown>): Promise<boolean> => {
  const waiting = Symbol('waiting');
  const turn = new Promise((done) => setTimeout(() => done(waiting), 20));
  return (await Promise.race([call.catch(() => null), turn])) === waiting;
};

beforeEach(() => {
  factoryReset();
});

describe('connecting a wallet', () => {
  it('hands the computer build the request in its own shapes', async () => {
    const { asked } = await connected();
    expect(asked('connect')).toEqual([
      [
        'connect',
        {
          config: { network: 'regtest' },
          seed: { type: 'mnemonic', mnemonic: 'abandon ability' },
          storageDir: diskPath('/data/wallet'),
        },
      ],
    ]);
  });

  it("keeps the wallet's files in this phone's own folder, made when they are needed", async () => {
    await connected();
    expect(existsSync(diskPath('/data/wallet'))).toBe(true);
    expect(existsSync('/data/wallet')).toBe(false);
  });

  it('takes a seed given as raw bytes', async () => {
    const { library, asked } = appStarts();
    await library.connect({
      ...request(library),
      seed: library.Seed.Entropy.new(Uint8Array.from([7, 8]).buffer),
    });
    expect(asked('connect')[0][1]).toMatchObject({ seed: { type: 'entropy', 0: 7, 1: 8 } });
  });

  it('says why it could not, as an error the app checks for', async () => {
    const { library, computer } = appStarts();
    computer.answers.connect = () => {
      throw Object.assign(new Error('Invalid input: no such words'), { kind: 'invalidInput' });
    };
    const failure = await library.connect(request(library)).catch((error: unknown) => error);
    expect(library.SdkError.InvalidInput.instanceOf(failure)).toBe(true);
    expect(failure.inner).toEqual(['no such words']);
  });
});

describe('an app that is killed', () => {
  it('leaves no wallet connected', async () => {
    const { asked } = await connected();
    killApp();
    expect(asked('disconnect')).toHaveLength(1);
  });

  it('keeps its wallet while Blink is down: the wallet has a network of its own', async () => {
    const { asked } = await connected();
    breakNetwork(['blink-down'], [{ effect: 'refuse' }]);
    expect(asked('disconnect')).toHaveLength(0);
  });

  it('is not troubled by a wallet that would not disconnect', async () => {
    const { computer } = await connected();
    computer.answers.disconnect = () => {
      throw new Error('already gone');
    };
    killApp();
    await isPending(Promise.resolve());
    expect(phone().uncaught).toEqual([]);
  });

  it('gets no wallet it was still waiting for, and leaves that one disconnected too', async () => {
    const { library, asked } = appStarts();
    const connecting = library.connect(request(library));
    killApp();
    expect(await isPending(connecting)).toBe(true);
    expect(asked('disconnect')).toHaveLength(1);
    expect(phone().running.connections.size).toBe(0);
  });

  it('is not told that its wallet could not connect', async () => {
    const { library, computer } = appStarts();
    computer.answers.connect = () => {
      throw new Error('no answer');
    };
    const connecting = library.connect(request(library));
    killApp();
    expect(await isPending(connecting)).toBe(true);
  });

  it('gets no answer to a call, whether it was made before or after, answered or refused', async () => {
    const { sdk, computer, asked } = await connected();
    computer.answers.parse = () => ({ type: 'nothing' });
    computer.answers.shares = () => {
      throw new Error('no answer');
    };
    const calls = [sdk.parse('before'), sdk.shares()];
    killApp();
    calls.push(sdk.parse('after'));
    expect(await Promise.all(calls.map(isPending))).toEqual([true, true, true]);
    expect(asked('parse')).toEqual([['parse', 'before']]);
  });

  it('hears no more events and writes no more of the log', async () => {
    const { sdk, computer, library } = await connected();
    const heard: unknown[] = [];
    await sdk.addEventListener({ onEvent: (event: unknown) => heard.push(event) });
    library.initLogging(undefined, { log: (line: unknown) => heard.push(line) });
    killApp();
    const [, { onEvent }] = computer.asked.find(([name]) => name === 'addEventListener') as Untyped;
    const [, { log }] = computer.asked.find(([name]) => name === 'initLogging') as Untyped;
    onEvent({ type: 'synced' });
    log({ line: 'late', level: 'INFO' });
    expect(heard).toEqual([]);
  });
});

describe('what the wallet answers', () => {
  it('has its amounts, times and bytes as the phone package types them', async () => {
    const { sdk, computer } = await connected();
    computer.answers.getInfo = () => ({
      identityPubkey: '02ab',
      balanceSats: 1500,
      lastSyncedAt: 1700,
      tokenBalances: new Map([
        [
          'usdb',
          {
            balance: 25n,
            tokenMetadata: { identifier: 'usdb', maxSupply: 9n, extraMetadata: [1, 2] },
          },
        ],
      ]),
    });
    const info = await sdk.getInfo({});
    expect(info).toEqual({
      identityPubkey: '02ab',
      balanceSats: 1500n,
      lastSyncedAt: 1700n,
      tokenBalances: new Map([
        [
          'usdb',
          {
            balance: 25n,
            tokenMetadata: {
              identifier: 'usdb',
              maxSupply: 9n,
              extraMetadata: Uint8Array.from([1, 2]).buffer,
            },
          },
        ],
      ]),
    });
  });

  it('reads a map the computer build wrote as an object, and names what is not there', async () => {
    const { sdk, computer } = await connected();
    computer.answers.getInfo = () => ({ balanceSats: 0.9, tokenBalances: { a: null } });
    const info = await sdk.getInfo({});
    expect(info).toMatchObject({ balanceSats: 0n, tokenBalances: new Map([['a', undefined]]) });
    expect('lastSyncedAt' in info).toBe(true);
  });

  it('is one of the phone package’s own kinds, which the app checks for', async () => {
    const { sdk, computer, library } = await connected();
    computer.answers.parse = (address: string) => ({
      type: 'bitcoinAddress',
      address,
      network: 'regtest',
    });
    const parsed = await sdk.parse('bcrt1q');
    expect(library.InputType.BitcoinAddress.instanceOf(parsed)).toBe(true);
    expect(parsed.inner[0]).toEqual({ address: 'bcrt1q', network: library.Network.Regtest });
  });

  it('goes through as it is where the phone package has no such kind or name', async () => {
    const { sdk, computer } = await connected();
    computer.answers.parse = () => ({ type: 'nothing' });
    expect(await sdk.parse('?')).toEqual({ tag: 'Nothing', inner: {} });
    computer.answers.parse = () => ({ type: 'brandNew', depth: 1 });
    expect(await sdk.parse('?')).toEqual({ tag: 'BrandNew', inner: {} });
    computer.answers.parse = () => 'plain words';
    expect(await sdk.parse('?')).toBe('plain words');
  });

  it('counts a list of amounts in whole satoshis', async () => {
    const { sdk, computer } = await connected();
    computer.answers.shares = () => ({ type: 'even', targetAmounts: [1, 2n] });
    expect((await sdk.shares()).inner).toEqual({ targetAmounts: [1n, 2n] });
  });

  it('is nothing when there is nothing', async () => {
    const { sdk } = await connected();
    expect(await sdk.disconnect()).toBeUndefined();
  });
});

describe('what the wallet is asked', () => {
  it('goes over in the computer build’s shapes, and comes back in the phone’s', async () => {
    const { sdk, computer, library, asked } = await connected();
    computer.answers.tell = (all: unknown) => all;
    const deposit = { txid: 'aa', vout: 1, amountSats: 7n };
    const all = {
      amount: 3n,
      fee: 2,
      network: library.Network.Mainnet,
      weather: 4,
      deposits: [deposit],
      names: new Map([['a', 5n]]),
      input: library.InputType.BitcoinAddress.new({ address: 'bc1', network: 0 }),
      details: 'an address in words',
    };
    const back = await sdk.tell(all, 'a note', { signal: undefined });
    expect(asked('tell')[0].slice(1)).toEqual([
      {
        amount: 3,
        fee: 2n,
        network: 'mainnet',
        weather: 4,
        deposits: [{ txid: 'aa', vout: 1, amountSats: 7 }],
        names: new Map([['a', 5]]),
        input: { type: 'bitcoinAddress', address: 'bc1', network: 'mainnet' },
        details: 'an address in words',
      },
      'a note',
      { signal: undefined },
    ]);
    expect(back).toMatchObject({
      fee: 2n,
      network: library.Network.Mainnet,
      deposits: [deposit],
      details: 'an address in words',
    });
  });

  it.each([
    ['a kind that holds nothing', { tag: 'Nothing' }, { type: 'nothing' }],
    [
      'a kind only the phone package has',
      { tag: 'BrandNew', inner: { a: 1 } },
      { type: 'brandNew' },
    ],
    ['no kind at all', { address: 'bc1' }, { address: 'bc1' }],
  ])('takes %s', async (_what, input, sent) => {
    const { sdk, asked } = await connected();
    await sdk.tell({ input, network: 'regtest' });
    expect(asked('tell')[0][1]).toEqual({ input: sent, network: 'regtest' });
  });
});

describe('an error of the wallet', () => {
  const refused = async (error: unknown) => {
    const { sdk, computer, library } = await connected();
    computer.answers.parse = () => {
      throw error;
    };
    const failure = await sdk.parse('').then(
      () => null,
      (caught: unknown) => caught,
    );
    return { failure, SdkError: library.SdkError };
  };
  const ofKind = (kind: string, message: string, more = {}) =>
    Object.assign(new Error(message), { kind, ...more });

  it('holds its text without the words that name its kind', async () => {
    const { failure, SdkError } = await refused(
      ofKind('chainServiceError', 'Chain service error: down'),
    );
    expect(SdkError.ChainServiceError.instanceOf(failure)).toBe(true);
    expect(failure.inner).toEqual(['down']);
  });

  it('holds its whole text when that does not name its kind', async () => {
    const { failure } = await refused(ofKind('networkError', 'the line is dead'));
    expect(failure.inner).toEqual(['the line is dead']);
  });

  it('holds nothing when its kind does not', async () => {
    const { failure, SdkError } = await refused(ofKind('optimizationCancelled', 'Cancelled'));
    expect(SdkError.OptimizationCancelled.instanceOf(failure)).toBe(true);
    expect(failure.inner).toBeUndefined();
  });

  it.each([
    ['Conversion amount is below the minimum of 5', true],
    ['Conversion amount is above the maximum of 9', false],
  ])('says of "%s" which bound it is', async (message, tooSmall) => {
    const { failure, SdkError } = await refused(
      ofKind('conversionAmountOutOfRange', message, { docsUrl: 'https://guide' }),
    );
    expect(SdkError.ConversionAmountOutOfRange.instanceOf(failure)).toBe(true);
    expect(failure.inner).toEqual({
      reason: message,
      tooSmall,
      boundAmount: undefined,
      docsUrl: 'https://guide',
    });
  });

  it('gives a kind with fields those the computer build carried', async () => {
    const { failure } = await refused(ofKind('crossChainDisabled', 'Off', { docsUrl: 'guide' }));
    expect(failure.inner).toEqual({ docsUrl: 'guide' });
  });

  it.each([
    ['of a kind the phone package lacks', ofKind('meteorite', 'boom'), 'boom'],
    ['that names no kind', new Error('boom'), 'boom'],
    ['that is only words', 'boom', 'boom'],
    ['that is nothing', null, 'null'],
  ])('%s is a generic one', async (_what, error, text) => {
    const { failure, SdkError } = await refused(error);
    expect(SdkError.Generic.instanceOf(failure)).toBe(true);
    expect(failure.inner).toEqual([text]);
  });
});

describe('events', () => {
  it('reach the app as the phone package’s own', async () => {
    const { sdk, computer, library } = await connected();
    const heard: Untyped[] = [];
    computer.answers.addEventListener = ({ onEvent }) => {
      onEvent({ type: 'synced' });
      onEvent({ type: 'newDeposits', newDeposits: [{ txid: 'aa', vout: 0, amountSats: 5 }] });
      return 'listener-1';
    };
    expect(await sdk.addEventListener({ onEvent: (event: Untyped) => heard.push(event) })).toBe(
      'listener-1',
    );
    expect(library.SdkEvent.Synced.instanceOf(heard[0])).toBe(true);
    expect(library.SdkEvent.NewDeposits.instanceOf(heard[1])).toBe(true);
    expect(heard[1].inner.newDeposits).toEqual([{ txid: 'aa', vout: 0, amountSats: 5n }]);
  });
});

describe('what is not simulated', () => {
  it('fails by name: a method the computer build does not have, and one it only declares', async () => {
    const { sdk } = await connected();
    expect(() => sdk.launchRocket).toThrow(
      "virtual phone: the Breez library's BreezSdk.launchRocket is not simulated",
    );
    expect(() => sdk.promised).toThrow('BreezSdk.promised is not simulated');
  });

  it('is no promise, so an await gives the wallet itself', async () => {
    const { sdk } = await connected();
    expect(sdk.then).toBeUndefined();
    expect(sdk[Symbol.iterator]).toBeUndefined();
    expect(sdk.getInfo).toBe(sdk.getInfo);
  });

  it('is found out at the start when the library has a type nobody wrote a rule for', () => {
    expect(() => appStarts(`${TYPES}\nexport type Odd = string;\n`)).toThrow(
      "does not know the shape of the Breez library's type Odd: string",
    );
  });
});

describe('without a wallet', () => {
  it('gives the settings a wallet starts with', () => {
    const { library, computer, asked } = appStarts();
    computer.answers.defaultConfig = (network) => ({
      network,
      maxDepositClaimFee: { type: 'rate', satPerVbyte: 1 },
    });
    const config = library.defaultConfig(library.Network.Regtest);
    expect(asked('defaultConfig')).toEqual([['defaultConfig', 'regtest']]);
    expect(config.network).toBe(library.Network.Regtest);
    expect(library.Fee.Rate.instanceOf(config.maxDepositClaimFee)).toBe(true);
    expect(config.maxDepositClaimFee.inner).toEqual({ satPerVbyte: 1n });
  });

  it('gives the signers of a phrase, and lets go of them', async () => {
    const { library, computer, asked } = appStarts();
    computer.answers.defaultExternalSigners = () => ({
      breezSigner: { free: computer.sdk.free },
      sparkSigner: { getIdentityPublicKey: async () => ({ bytes: [2, 3] }) },
    });
    const { breezSigner, sparkSigner } = library.defaultExternalSigners(
      'abandon ability',
      undefined,
      library.Network.Regtest,
      0,
    );
    expect(asked('defaultExternalSigners')[0].slice(1)).toEqual([
      'abandon ability',
      undefined,
      'regtest',
      0,
    ]);
    expect((await sparkSigner.getIdentityPublicKey()).bytes).toHaveLength(2);
    breezSigner.uniffiDestroy();
    expect(asked('free')).toHaveLength(1);
    expect(() => sparkSigner.uniffiDestroy).toThrow('uniffiDestroy is not simulated');
  });

  it('refuses a phrase that is none with an error the app checks for', () => {
    const { library, computer } = appStarts();
    computer.answers.defaultExternalSigners = () => {
      throw Object.assign(new Error('bad words'), { kind: 'signer' });
    };
    expect(() => library.defaultExternalSigners('', undefined, 1)).toThrow(library.SdkError.Signer);
  });

  it('says how the wallet’s network is doing', async () => {
    const { library, computer } = appStarts();
    computer.answers.getSparkStatus = () => ({ status: 'sunny' });
    expect(await library.getSparkStatus()).toEqual({ status: 'sunny' });
  });

  it('is the same library by its default export, with no native half behind it', () => {
    const { library } = appStarts();
    expect(library.default.connect).toBe(library.connect);
    expect(() => (globalThis as Untyped).NativeBreezSdkSpark.anything).toThrow('is not simulated');
  });
});

describe('the log', () => {
  const entryOf = (line: string) => ({ line, level: 'INFO' });
  it('goes to a file in the folder the app names and to the app', () => {
    const { library, asked } = appStarts();
    const heard: unknown[] = [];
    library.initLogging('/data/logs', { log: (said: unknown) => heard.push(said) }, 'info');
    const file = diskPath('/data/logs/sdk.log');
    expect(readFileSync(file, 'utf8')).toBe('');
    const [, { log }, filter] = asked('initLogging')[0] as Untyped;
    expect(filter).toBe('info');
    log(entryOf('hello'));
    expect(readFileSync(file, 'utf8')).toMatch(/^\[\S+ INFO\] hello\n$/);
    expect(heard).toEqual([entryOf('hello')]);
  });

  it('goes nowhere when the app asks for neither, and a second start of it is no error', async () => {
    const { library, computer, asked } = appStarts();
    computer.answers.initLogging = () => {
      throw new Error('already started');
    };
    library.initLogging();
    const [, { log }] = asked('initLogging')[0] as Untyped;
    expect(() => log(entryOf('hello'))).not.toThrow();
    await isPending(Promise.resolve());
    expect(phone().uncaught).toEqual([]);
  });
});
