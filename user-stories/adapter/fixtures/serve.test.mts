import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BASHES, sandbox } from '../../../dev/bin/testing/fake-tools.mts';

const SCRIPT = 'user-stories/adapter/fixtures/serve.sh';

for (const { path, version } of BASHES)
  describe(`serve.sh on bash ${version}`, () => {
    const box = () => {
      const here = sandbox(path, [SCRIPT]);
      here.tool('pnpm', 'record "$COMPOSE_PROJECT_NAME, proxy $STORY_PROXY_PORT"; exit 6');
      return here;
    };

    it("serves on this checkout's ports, against its own backend, and ends as the service ends", () => {
      const { root, run, calls } = box();
      assert.equal(run(SCRIPT).status, 6);
      assert.deepEqual(calls(), [
        `pnpm --dir ${root} exec story-contract fixtures --config user-stories/story-contract.config.mts --port 9004`,
        'blink-mobile-backend-9000, proxy 9005',
      ]);
    });

    it('takes the ports and the backend it is told, and passes its arguments on', () => {
      const { run, calls } = box();
      run(SCRIPT, ['--coverage'], {
        STORY_FIXTURES_PORT: '1',
        STORY_PROXY_PORT: '2',
        COMPOSE_PROJECT_NAME: 'mine',
      });
      assert.match(calls()[0] ?? '', / --port 1 --coverage$/);
      assert.equal(calls()[1], 'mine, proxy 2');
    });

    it("stops when this checkout's ports cannot be worked out", () => {
      const { run, calls } = box();
      assert.notEqual(run(SCRIPT, [], { APP_PORT_BASE: 'none' }).status, 0);
      assert.deepEqual(calls(), []);
    });
  });
