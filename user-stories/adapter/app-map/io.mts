// The generator's file and console access, rooted at the repository.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Io } from './generate.mts';

type Stream = { write(text: string): unknown };

export const nodeIo = (root: string, streams: { out: Stream; err: Stream }): Io => ({
  read: (file) => {
    try {
      return readFileSync(path.join(root, file), 'utf8');
    } catch {
      return null;
    }
  },
  write: (file, text) => writeFileSync(path.join(root, file), text),
  out: (line) => streams.out.write(`${line}\n`),
  err: (line) => streams.err.write(`${line}\n`),
});
