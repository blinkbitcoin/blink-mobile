import { homedir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { nodeFileSystem } from '../adapters/node-file-system.mts';
import { nodeProcessRunner } from '../adapters/node-process-runner.mts';
import { streamLogger } from '../adapters/stream-logger.mts';
import type { FileSystem } from '../ports/file-system.mts';
import type { Logger } from '../ports/logger.mts';
import type { ProcessRunner } from '../ports/process-runner.mts';

/** Everything the CLI takes from the process, so a test can hand it fakes instead. */
export type Runtime = {
  readonly fs: FileSystem;
  readonly runner: ProcessRunner;
  readonly logger: Logger;
  readonly cwd: string;
  /** The process's environment: read for flags and to see a key is set, never printed. */
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly home: string;
  loadModule(file: string): Promise<unknown>;
  /** Loads a module afresh, past the module cache: a proposal is rewritten between loads. */
  loadFresh(file: string): Promise<unknown>;
  /** Settles when the process is asked to stop (Ctrl-C, SIGTERM): what a service waits on. */
  untilStopped(): Promise<void>;
  /** The time now, ISO 8601. */
  now(): string;
  /** Settles after the given milliseconds. */
  wait(ms: number): Promise<void>;
};

const STOP_SIGNALS = ['SIGINT', 'SIGTERM'] as const;

const untilStopped = (): Promise<void> =>
  new Promise((resolve) => {
    const stop = (): void => {
      for (const signal of STOP_SIGNALS) process.off(signal, stop);
      resolve();
    };
    for (const signal of STOP_SIGNALS) process.once(signal, stop);
  });

let loads = 0;

export const nodeRuntime = (): Runtime => ({
  fs: nodeFileSystem(),
  runner: nodeProcessRunner(),
  logger: streamLogger(process.stdout, process.stderr),
  cwd: process.cwd(),
  env: process.env,
  home: homedir(),
  loadModule: (file) => import(pathToFileURL(file).href),
  loadFresh: (file) => import(`${pathToFileURL(file).href}?fresh=${++loads}`),
  untilStopped,
  now: () => new Date().toISOString(),
  wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
});
