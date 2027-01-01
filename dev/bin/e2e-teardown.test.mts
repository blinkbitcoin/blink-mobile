import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BASHES, sandbox } from './testing/fake-tools.mts';

const SCRIPT = 'dev/bin/e2e-teardown.sh';

for (const { path, version } of BASHES)
  describe(`e2e-teardown.sh on bash ${version}`, () => {
    const box = (backend: string) => {
      const here = sandbox(path, [SCRIPT]);
      here.tool('backend');
      here.file('dev/bin/backend.sh', `backend "$@" "DUMP=\${DUMP:-}"\n${backend}`);
      return here;
    };

    it('stops the backend, and keeps no logs when no folder is given for them', () => {
      const { run, calls } = box('');
      assert.equal(run(SCRIPT).status, 0);
      assert.deepEqual(calls(), ['backend down DUMP=']);
    });

    it("keeps the backend's logs with the run's, then stops it", () => {
      const { root, run, calls, exists } = box('');
      assert.equal(run(SCRIPT, [], { WORKFLOWS_OUT: `${root}/out/run` }).status, 0);
      assert.ok(exists('out/run'));
      assert.deepEqual(calls(), [
        `backend dump DUMP=${root}/out/run/backend.log`,
        'backend down DUMP=',
      ]);
    });

    it('stops the backend when its logs could not be kept', () => {
      const { root, run, calls } = box('[ "$1" != dump ]\n');
      assert.equal(run(SCRIPT, [], { WORKFLOWS_OUT: `${root}/out` }).status, 0);
      assert.equal(calls().at(-1), 'backend down DUMP=');
    });

    it("leaves the backend running on GitHub's own machine, which is thrown away", () => {
      const { root, run, calls } = box('');
      const env = { WORKFLOWS_OUT: `${root}/out`, RUNNER_ENVIRONMENT: 'github-hosted' };
      assert.equal(run(SCRIPT, [], env).status, 0);
      assert.deepEqual(calls(), [`backend dump DUMP=${root}/out/backend.log`]);
    });

    it('stops the backend on a machine of our own, which is kept', () => {
      const { run, calls } = box('');
      assert.equal(run(SCRIPT, [], { RUNNER_ENVIRONMENT: 'self-hosted' }).status, 0);
      assert.deepEqual(calls(), ['backend down DUMP=']);
    });

    it('fails when the backend did not stop', () => {
      const { run } = box('exit 4\n');
      assert.equal(run(SCRIPT).status, 4);
    });
  });
