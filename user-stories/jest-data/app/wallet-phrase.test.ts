/* Which recovery phrase a new wallet gets: the app's own generator's, or the one a run keeps. */
import {
  chmodSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startWith } from '@blinkbitcoin/story-contract/jest/testing';
import { walletPhrase } from './wallet-phrase';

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

  it('never replaces a kept phrase it cannot read', () => {
    process.env.STORY_WALLET_DIR = folder();
    process.env.JEST_WORKER_ID = '5';
    walletPhrase(() => 'kept');
    const file = join(process.env.STORY_WALLET_DIR, 'wallet-5.phrase');
    chmodSync(file, 0o000);
    expect(() => walletPhrase(() => 'another')).toThrow('EEXIST');
    chmodSync(file, 0o600);
    expect(readFileSync(file, 'utf8')).toBe('kept\n');
  });

  it('is the first worker’s when nothing says which worker this is', () => {
    process.env.STORY_WALLET_DIR = folder();
    delete process.env.JEST_WORKER_ID;
    walletPhrase(() => 'phrase');
    writeFileSync(join(process.env.STORY_WALLET_DIR, 'wallet-1.phrase'), 'kept before\n');
    expect(walletPhrase(() => 'phrase')).toBe('kept before');
  });

  it('is a valid one, another each time, as the app asks for it', () => {
    delete process.env.STORY_WALLET_DIR;
    const bip39: typeof import('bip39') = startWith('bip39');
    const [one, two] = [bip39.generateMnemonic(), bip39.generateMnemonic()];
    expect([one, two].map((phrase) => bip39.validateMnemonic(phrase))).toEqual([true, true]);
    expect(one).not.toBe(two);
  });
});
