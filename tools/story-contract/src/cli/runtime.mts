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
  loadModule(file: string): Promise<unknown>;
};

export const nodeRuntime = (): Runtime => ({
  fs: nodeFileSystem(),
  runner: nodeProcessRunner(),
  logger: streamLogger(process.stdout, process.stderr),
  cwd: process.cwd(),
  loadModule: (file) => import(pathToFileURL(file).href),
});
