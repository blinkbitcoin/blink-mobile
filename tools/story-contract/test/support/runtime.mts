import type { Runtime } from '../../src/cli/runtime.mts';
import type { ProcessRunner } from '../../src/ports/process-runner.mts';
import {
  type MemoryFileSystem,
  memoryFileSystem,
  ok,
  type RecordingLogger,
  recordingLogger,
  scriptedRunner,
} from './fakes.mts';

export type FakeRuntime = Runtime & {
  readonly fs: MemoryFileSystem;
  readonly logger: RecordingLogger;
};

type FakeRuntimeOptions = {
  /** The default export of each config module, keyed by absolute path. */
  readonly modules?: Record<string, unknown>;
  readonly cwd?: string;
  readonly runner?: ProcessRunner;
  readonly fs?: MemoryFileSystem;
  readonly env?: Record<string, string>;
};

export const fakeRuntime = ({
  modules = {},
  cwd = '/repo',
  runner,
  fs,
  env = {},
}: FakeRuntimeOptions = {}): FakeRuntime => {
  const loadModule = async (file: string) => {
    if (!(file in modules)) throw new Error(`Cannot find module '${file}'`);
    return { default: modules[file] };
  };
  return {
    fs: fs ?? memoryFileSystem(),
    runner: runner ?? scriptedRunner(() => ok()),
    logger: recordingLogger(),
    cwd,
    env,
    home: '/home',
    loadModule,
    loadFresh: loadModule,
    untilStopped: async () => {},
    now: () => '2026-12-11T12:00:00.000Z',
    // Nothing waits in a test.
    wait: async () => {},
  };
};
