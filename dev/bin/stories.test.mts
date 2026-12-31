import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BASHES, sandbox } from './testing/fake-tools.mts';

const SCRIPT = 'dev/bin/stories.sh';
const PLAY = 'exec story-contract run --config user-stories/story-contract.config.mts';

for (const { path, version } of BASHES)
  describe(`stories.sh on bash ${version}`, () => {
    const box = () => {
      const here = sandbox(path, [SCRIPT]);
      here.tool('pnpm', 'record "env $STORY_BACKEND_PORT $STORY_FIXTURES_URL $WEB_PREVIEW_PORT"');
      return here;
    };

    for (const [adapter, how] of [
      ['jest', ' --jest'],
      ['browser', ' --web'],
      ['emulator', ''],
    ])
      it(`plays the stories with ${adapter}, on this checkout's ports`, () => {
        const { root, run, calls } = box();
        const env = { BREEZ_API_KEY: 'a key of this test' };
        const { status, stderr } = run(SCRIPT, [adapter as string, '--id', 'send-051'], env);
        assert.deepEqual([status, stderr], [0, '']);
        assert.deepEqual(calls(), [
          `pnpm --dir ${root} ${PLAY}${how} --id send-051`,
          'env 9002 http://127.0.0.1:9004 9003',
        ]);
      });

    it('leaves out the stories on the real Breez library without its key, and says so', () => {
      const { root, run, calls } = box();
      const { status, stderr } = run(SCRIPT, ['jest', '--smoke'], { BREEZ_API_KEY: '' });
      assert.equal(status, 0);
      assert.match(stderr, /^Warning: BREEZ_API_KEY is not provided, so .* are skipped/);
      assert.equal(
        calls()[0],
        `pnpm --dir ${root} ${PLAY} --jest --without credentials:breez --smoke`,
      );
      // The browser plays that library itself, and the emulator's app was built with its key.
      for (const adapter of ['browser', 'emulator'])
        assert.equal(run(SCRIPT, [adapter], { BREEZ_API_KEY: '' }).stderr, '');
    });

    it('leaves a backend and fixtures the caller names as they are', () => {
      const { run, calls } = box();
      const env = { STORY_BACKEND_PORT: '1', STORY_FIXTURES_URL: 'http://elsewhere' };
      assert.equal(run(SCRIPT, ['jest'], env).status, 0);
      assert.equal(calls().at(-1), 'env 1 http://elsewhere 9003');
    });

    it('ends as the stories end', () => {
      const here = sandbox(path, [SCRIPT]);
      here.tool('pnpm', 'exit 1');
      assert.equal(here.run(SCRIPT, ['jest']).status, 1);
    });

    it('says how it is used, when it is not told what to play them with', () => {
      const { run, calls } = box();
      for (const args of [[], ['phone']]) {
        const { status, stdout } = run(SCRIPT, args);
        assert.equal(status, 2);
        assert.match(stdout, /Usage: dev\/bin\/stories\.sh jest\|browser\|emulator/);
      }
      assert.deepEqual(calls(), []);
    });
  });
