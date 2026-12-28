import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BASHES, sandbox } from './testing/fake-tools.mts';

const SCRIPT = 'dev/bin/clear-dev-app.sh';

for (const { path, version } of BASHES)
  describe(`clear-dev-app.sh on bash ${version}`, () => {
    const box = () => sandbox(path, [SCRIPT]);

    it('clears nothing when the app is not installed', () => {
      const { run, tool, calls } = box();
      tool('adb', 'exit 1');
      const { status, stderr } = run(SCRIPT);
      assert.equal(status, 0);
      assert.match(stderr, /com\.galoyapp is not installed; nothing to clear/);
      assert.deepEqual(calls(), ['adb shell pm path com.galoyapp']);
    });

    it('clears the data of a debug build', () => {
      const { run, tool, calls } = box();
      tool('adb');
      const { status, stderr } = run(SCRIPT);
      assert.equal(status, 0);
      assert.match(stderr, /cleared the debug build's data/);
      assert.equal(calls().at(-1), 'adb shell pm clear com.galoyapp');
    });

    it('refuses to touch an app that is not a debug build: it may hold a real wallet', () => {
      const { run, tool, calls } = box();
      tool('adb', 'case "$*" in *run-as*) exit 1 ;; esac');
      const { status, stderr } = run(SCRIPT);
      assert.equal(status, 1);
      assert.match(stderr, /refusing: the installed com\.galoyapp is not a debug build/);
      assert.ok(!calls().some((call) => call.includes('pm clear')));
    });

    it('fails when the data could not be cleared, and does not say it was', () => {
      const { run, tool } = box();
      tool('adb', 'case "$*" in *"pm clear"*) exit 5 ;; esac');
      const { status, stderr } = run(SCRIPT);
      assert.equal(status, 5);
      assert.doesNotMatch(stderr, /cleared/);
    });
  });
