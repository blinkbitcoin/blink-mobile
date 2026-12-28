import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BASHES, sandbox } from './testing/fake-tools.mts';

const SCRIPT = 'dev/bin/connect.sh';
const PREFERENCES = "adb shell run-as com.galoyapp sh -c 'mkdir -p shared_prefs && cat >";

/** An Android device: an emulator or not, with these preferences of the app on it. */
const device = ({ emulator = true, installed = true, preferences = '' } = {}) => `
case "$*" in
  *getprop*) printf '%s\\r\\n' ${emulator ? 1 : 0} ;;
  *"pm path"*) exit ${installed ? 0 : 1} ;;
  *"cat > shared_prefs"*) cat >"$FAKES/preferences" ;;
  *"run-as com.galoyapp cat"*) ${preferences ? `printf '%s\\r\\n' ${preferences}` : 'exit 1'} ;;
esac`;

for (const { path, version } of BASHES)
  describe(`connect.sh on bash ${version}`, () => {
    const box = () => sandbox(path, [SCRIPT]);
    const written = ({ read }: ReturnType<typeof box>) => read('../fakes/preferences');

    it('says how to call it, and fails, without a platform', () => {
      const { run, calls } = box();
      const { status, stdout } = run(SCRIPT);
      assert.equal(status, 2);
      assert.match(
        stdout,
        /^Point a device's debug app[\s\S]*Usage: dev\/bin\/connect\.sh android\|ios/,
      );
      assert.match(stdout, /The app is restarted if it is installed, to load from here\.\n$/);
      assert.deepEqual(calls(), []);
    });

    it('sends an emulator to Metro and the backend, the app stopped while its preferences change', () => {
      const here = box();
      here.tool('adb', device());
      const { status, stderr } = here.run(SCRIPT, ['android'], { ANDROID_SERIAL: 'emulator-5554' });
      assert.equal(status, 0, stderr);
      const calls = here.calls();
      assert.deepEqual(calls.slice(0, 4), [
        'adb reverse tcp:9001 tcp:9001',
        'adb reverse tcp:9002 tcp:9002',
        'adb shell pm path com.galoyapp',
        'adb shell am force-stop com.galoyapp',
      ]);
      assert.ok(calls.some((call) => call.startsWith(PREFERENCES)));
      assert.equal(calls.at(-1), 'adb shell am start -n com.galoyapp/.MainActivity');
      assert.equal(
        written(here),
        `<?xml version='1.0' encoding='utf-8' standalone='yes' ?>
<map>
    <string name="debug_http_host">10.0.2.2:9001</string>
</map>
`,
      );
      assert.match(stderr, /emulator-5554: com\.galoyapp on Metro 10\.0\.2\.2:9001, backend 9002/);
    });

    it('keeps the other preferences, and replaces the address it set before', () => {
      const here = box();
      const lines = [
        "<?xml version='1.0' encoding='utf-8' standalone='yes' ?>",
        '<map>',
        '    <string name="debug_http_host">10.0.2.2:8081</string>',
        '    <boolean name="hot_module_replacement" value="true" />',
        '</map>',
      ];
      here.tool(
        'adb',
        device({ preferences: lines.map((line) => JSON.stringify(line)).join(' ') }),
      );
      assert.equal(here.run(SCRIPT, ['android']).status, 0);
      assert.equal(
        written(here),
        `<?xml version='1.0' encoding='utf-8' standalone='yes' ?>
<map>
    <boolean name="hot_module_replacement" value="true" />
    <string name="debug_http_host">10.0.2.2:9001</string>
</map>
`,
      );
    });

    it('sends a phone on a cable to localhost, through its reversed ports', () => {
      const here = box();
      here.tool('adb', device({ emulator: false }));
      const { stderr } = here.run(SCRIPT, ['android']);
      assert.match(written(here), />localhost:9001</);
      assert.match(stderr, /the device: com\.galoyapp on Metro localhost:9001/);
    });

    it("leads the device's backend port to the story proxy when it is up", () => {
      const here = box();
      here.tool('adb', device());
      here.run(SCRIPT, ['android'], { STORY_PROXY_PORT: '9005' });
      assert.equal(here.calls()[1], 'adb reverse tcp:9002 tcp:9005');
    });

    it('only reverses the ports when the app is not installed yet', () => {
      const here = box();
      here.tool('adb', device({ installed: false }));
      const { status, stderr } = here.run(SCRIPT, ['android']);
      assert.equal(status, 0);
      assert.match(stderr, /the device: ports 9001 and 9002 reversed; install the app/);
      assert.equal(here.calls().length, 3);
    });

    it('fails when no device takes the ports', () => {
      const here = box();
      here.tool('adb', 'exit 1');
      assert.equal(here.run(SCRIPT, ['android']).status, 1);
      assert.equal(here.calls().length, 1);
    });

    it('sends the booted simulator to Metro and starts the app again', () => {
      const here = box();
      // An app that is not running cannot be stopped, which is no failure.
      here.tool('xcrun', 'case "$*" in *terminate*) exit 3 ;; esac');
      const { status, stderr } = here.run(SCRIPT, ['ios']);
      assert.equal(status, 0, stderr);
      assert.deepEqual(here.calls(), [
        'xcrun simctl spawn booted defaults write io.galoy.bitcoinbeach RCT_jsLocation localhost:9001',
        'xcrun simctl get_app_container booted io.galoy.bitcoinbeach',
        'xcrun simctl terminate booted io.galoy.bitcoinbeach',
        'xcrun simctl launch booted io.galoy.bitcoinbeach',
      ]);
      assert.match(stderr, /booted: io\.galoy\.bitcoinbeach on Metro localhost:9001, backend 9002/);
    });

    it('starts nothing on a simulator without the app, and takes the simulator it is named', () => {
      const here = box();
      here.tool('xcrun', 'case "$*" in *get_app_container*) exit 2 ;; esac');
      assert.equal(here.run(SCRIPT, ['ios'], { SIMULATOR: 'A-B' }).status, 0);
      assert.deepEqual(
        here.calls().map((call) => call.split(' ').slice(2, 4).join(' ')),
        ['spawn A-B', 'get_app_container A-B'],
      );
    });
  });
