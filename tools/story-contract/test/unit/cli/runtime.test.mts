import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, it } from 'node:test';
import { nodeRuntime } from '../../../src/cli/runtime.mts';

describe('nodeRuntime', () => {
  it('works in the process directory and loads modules by path', async () => {
    const runtime = nodeRuntime();
    assert.equal(runtime.cwd, process.cwd());
    const scratch = await runtime.fs.makeTempDir('story-contract-');
    const module = path.join(scratch, 'config.mts');
    await writeFile(module, "export default { source: { repo: 'o/r', path: 'p' } };\n");
    const loaded = (await runtime.loadModule(module)) as { default: unknown };
    assert.deepEqual(loaded.default, { source: { repo: 'o/r', path: 'p' } });
    await runtime.fs.removeTempDir(scratch);
  });

  it('waits as long as it is told', async () => {
    const started = performance.now();
    await nodeRuntime().wait(20);
    assert.ok(performance.now() - started >= 15);
  });

  it('tells the time as ISO 8601', () => {
    assert.match(nodeRuntime().now(), /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  });
});
