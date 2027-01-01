import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BASHES, sandbox } from './testing/fake-tools.mts';

const SCRIPT = 'dev/bin/stories-setup.sh';
const FIXTURES = 'user-stories/adapter/fixtures/serve.sh';

for (const { path, version } of BASHES)
  describe(`stories-setup.sh on bash ${version}`, () => {
    /** Each part notes its call, with the ports it was given; a server then answers for a while. */
    const UP = ': >"$FAKES/up-$name"; real-sleep 2';
    const ANSWERS =
      'case "$*" in *:9004) [ -e "$FAKES/up-fixtures" ] ;; *:9003) [ -e "$FAKES/up-web" ] ;; esac';
    const box = ({ backend = '', fixtures = UP, web = UP, curl = ANSWERS } = {}) => {
      const here = sandbox(path, [SCRIPT]);
      here.tool('backend');
      here.tool('fixtures', fixtures);
      here.tool('web', web);
      here.tool('curl', curl);
      here.tool('sleep', 'real-sleep 0.01');
      here.file('dev/bin/backend.sh', `backend "$@" "$MOCK_API_PORT"\n${backend}`);
      here.file(FIXTURES, `fixtures "$MOCK_API_PORT" "$STORY_PROXY_PORT"\n`);
      here.file('web/serve.sh', `web "$STORY_PROXY_PORT"\n`);
      const env = { WORKFLOWS_OUT: `${here.root}/out`, GITHUB_ENV: `${here.root}/env` };
      return {
        ...here,
        setup: (more: Record<string, string>) => here.run(SCRIPT, [], { ...env, ...more }),
      };
    };
    /** What was started, in any order: the parts run side by side. */
    const started = (calls: string[]) =>
      calls.filter((call) => /^(backend|fixtures|web) /.test(call)).sort();

    it('starts the backend and then the fixtures, for the stories in Jest', () => {
      const { setup, calls, read } = box();
      const { status, stderr } = setup({ STORIES_ADAPTER: 'jest', RUNNER_TEMP: '/runner' });
      assert.equal(status, 0, stderr);
      assert.deepEqual(started(calls()), ['backend up 9002', 'fixtures 9002 9005']);
      assert.ok(calls().some((call) => call.endsWith('http://127.0.0.1:9004')));
      assert.equal(
        read('env'),
        'STORY_FIXTURES_URL=http://127.0.0.1:9004\nSTORY_WALLET_DIR=/runner/story-wallets\n',
      );
    });

    it('builds and serves the app too, for the stories in a browser', () => {
      const { setup, calls } = box();
      assert.equal(setup({ STORIES_ADAPTER: 'browser' }).status, 0);
      assert.deepEqual(started(calls()), ['backend up 9002', 'fixtures 9002 9005', 'web 9005']);
      assert.ok(calls().some((call) => call.endsWith('http://localhost:9003')));
    });

    it("puts the story proxy on the backend's port for an emulator, which asks no other", () => {
      const { setup, calls } = box();
      assert.equal(setup({}).status, 0);
      assert.deepEqual(started(calls()), ['backend up 9005', 'fixtures 9005 9002']);
    });

    it('waits until each answers', () => {
      const { setup, calls } = box({ curl: '[ "$(turn curl)" -ge 4 ] || exit 7' });
      assert.equal(setup({ STORIES_ADAPTER: 'jest' }).status, 0);
      assert.equal(calls().filter((call) => call.startsWith('curl ')).length, 4);
    });

    it('fails with the end of its log when one does not come up', () => {
      const { setup, exists } = box({ fixtures: 'echo no such database; exit 1', curl: 'exit 7' });
      const { status, stderr } = setup({ STORIES_ADAPTER: 'jest' });
      assert.equal(status, 1);
      assert.match(stderr, /the fixtures did not come up; the end of its log:\nno such database/);
      assert.ok(!exists('env'));
    });

    it('starts nothing more when the backend does not come up', () => {
      const { setup, calls } = box({ backend: 'exit 6' });
      assert.equal(setup({ STORIES_ADAPTER: 'jest' }).status, 6);
      assert.deepEqual(calls(), ['backend up 9002']);
    });

    it('keeps its settings to itself outside GitHub', () => {
      const { setup, exists } = box();
      assert.equal(setup({ STORIES_ADAPTER: 'jest', GITHUB_ENV: '' }).status, 0);
      assert.ok(!exists('env'));
    });

    it('says what it lacks without a folder for its logs', () => {
      const { setup } = box();
      const { status, stderr } = setup({ WORKFLOWS_OUT: '' });
      assert.notEqual(status, 0);
      assert.match(stderr, /WORKFLOWS_OUT: the folder the run keeps its results in/);
    });
  });
