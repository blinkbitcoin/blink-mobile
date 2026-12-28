// The globals of Node that the app's libraries count on (node-libs-react-native/globals).
import { Buffer } from 'buffer/index.js';

type Run = (...args: unknown[]) => void;

const known = globalThis as { process?: { env?: object }; setImmediate?: unknown };

Object.assign(globalThis, {
  global: globalThis,
  Buffer,
  process: {
    ...known.process,
    env: { NODE_ENV: 'development', ...known.process?.env },
    nextTick: (run: Run, ...args: unknown[]) => queueMicrotask(() => run(...args)),
    browser: true,
    version: '',
    versions: {},
  },
  setImmediate:
    known.setImmediate ?? ((run: Run, ...args: unknown[]) => setTimeout(run, 0, ...args)),
  clearImmediate: clearTimeout,
});
