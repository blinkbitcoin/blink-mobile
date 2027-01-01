import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BASHES, sandbox } from './testing/fake-tools.mts';

const SCRIPT = 'dev/bin/e2e-setup.sh';

for (const { path, version } of BASHES)
  describe(`e2e-setup.sh on bash ${version}`, () => {
    it('starts the local backend beside it, and ends as that ends', () => {
      const { file, run, tool, calls } = sandbox(path, [SCRIPT]);
      tool('backend');
      file('dev/bin/backend.sh', 'backend "$@"; exit 7\n');
      assert.equal(run(SCRIPT).status, 7);
      assert.deepEqual(calls(), ['backend up']);
    });
  });
