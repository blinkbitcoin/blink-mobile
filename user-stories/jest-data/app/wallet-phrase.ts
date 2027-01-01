import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** The phrase FILE keeps, or undefined when there is none to read. */
const keptIn = (file: string): string | undefined => {
  try {
    return readFileSync(file, 'utf8').trim();
  } catch {
    return undefined;
  }
};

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
  let phrase = keptIn(file);
  if (phrase === undefined) {
    phrase = fresh();
    mkdirSync(kept, { recursive: true });
    // wx: a phrase that is there after all, unreadable or just written, is never replaced.
    writeFileSync(file, `${phrase}\n`, { mode: 0o600, flag: 'wx' });
  }
  appendFileSync(join(kept, 'used.log'), `${new Date().toISOString()} worker ${worker}\n`);
  return phrase;
};

/**
 * bip39 is plain JavaScript and runs as it is; only which phrase a new wallet gets is said here:
 * the library's own, unless the run keeps its wallets.
 */
export const bip39 = () => {
  const real = jest.requireActual('bip39');
  return {
    ...real,
    generateMnemonic: (...asked: unknown[]) => walletPhrase(() => real.generateMnemonic(...asked)),
  };
};
