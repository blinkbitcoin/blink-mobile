import { fixturesFromEnv } from './fixtures.mts';
import { nodeExec } from './node-exec.mts';

// contract.fixtures: Blink's fixtures against this checkout's local backend.
export default fixturesFromEnv(process.env, nodeExec, globalThis.fetch);
