// Writes user-stories/adapter/app-map.json from the app's source, or with --check fails
// when it is stale. The React Navigation AST scanner lives in @blinkbitcoin/story-contract.
import path from 'node:path';
import { nodeIo, runAppMap } from '@blinkbitcoin/story-contract/react-navigation';
import { appString } from '../app-strings.mts';

const root = path.resolve(import.meta.dirname, '../../..');

process.exitCode = runAppMap(
  process.argv.slice(2),
  nodeIo(root, { out: process.stdout, err: process.stderr }),
  appString,
);
