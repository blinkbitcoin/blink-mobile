// Writes user-stories/adapter/app-map.json from the app's source, or with --check fails
// when it is stale. See generate.mts.
import path from 'node:path';
import { appString } from '../app-strings.mts';
import { runAppMap } from './generate.mts';
import { nodeIo } from './io.mts';

const root = path.resolve(import.meta.dirname, '../../..');

process.exitCode = runAppMap(
  process.argv.slice(2),
  nodeIo(root, { out: process.stdout, err: process.stderr }),
  appString,
);
