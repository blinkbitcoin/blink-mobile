import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BASHES, sandbox } from './testing/fake-tools.mts';

const SCRIPT = 'dev/bin/stories-teardown.sh';

for (const { path, version } of BASHES)
  describe(`stories-teardown.sh on bash ${version}`, () => {
    const box = () => {
      const here = sandbox(path, [SCRIPT, 'dev/bin/e2e-teardown.sh']);
      here.tool('backend');
      here.file('dev/bin/backend.sh', `backend "$@" "DUMP=\${DUMP:-}"\n`);
      return here;
    };

    it("keeps the backend's logs beside the stories' reports, then stops it", () => {
      const { root, run, calls } = box();
      assert.equal(run(SCRIPT, [], { WORKFLOWS_OUT: `${root}/out` }).status, 0);
      assert.deepEqual(calls(), [
        `backend dump DUMP=${root}/out/forensics/backend.log`,
        'backend down DUMP=',
      ]);
    });

    it('says what it lacks without a folder for them', () => {
      const { run, calls } = box();
      const { status, stderr } = run(SCRIPT);
      assert.notEqual(status, 0);
      assert.match(stderr, /WORKFLOWS_OUT: the folder the run keeps its results in/);
      assert.deepEqual(calls(), []);
    });
  });
