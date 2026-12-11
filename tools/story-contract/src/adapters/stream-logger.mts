import type { Logger } from '../ports/logger.mts';

type Sink = { write(text: string): unknown };

/** Information to `out`; warnings and errors to `err`, marked so they stand out in CI logs. */
export const streamLogger = (out: Sink, err: Sink): Logger => ({
  info: (message) => out.write(`${message}\n`),
  warn: (message) => err.write(`warning: ${message}\n`),
  error: (message) => err.write(`error: ${message}\n`),
});
