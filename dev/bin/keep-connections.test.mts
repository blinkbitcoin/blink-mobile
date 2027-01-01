import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

const PRELOAD = join(import.meta.dirname, 'keep-connections.cjs');

/** How long a server lets an idle connection live, in a program started with these options. */
const idleLimit = (...options: string[]): number => {
  const program = `
    const server = require('node:http').createServer().listen(0, () => {
      console.log(server.address().port > 0 ? server.keepAliveTimeout : 'not listening');
      server.close();
    });`;
  return Number(execFileSync(process.execPath, [...options, '-e', program], { encoding: 'utf8' }));
};

describe('keep-connections.cjs', () => {
  it('leaves closing an idle connection to the caller, which Node would do itself', () => {
    assert.ok(idleLimit() > 0);
    assert.equal(idleLimit('--require', PRELOAD), 0);
  });

  it('is loaded by the API of the local backend', () => {
    const compose = readFileSync(join(import.meta.dirname, '../docker-compose.local.yml'), 'utf8');
    const [, inside] = compose.match(/\/bin\/keep-connections\.cjs:(\S+):ro/) ?? [];
    assert.ok(inside, 'not mounted');
    assert.match(compose, new RegExp(`NODE_OPTIONS: --require ${inside}\\n`));
  });
});
