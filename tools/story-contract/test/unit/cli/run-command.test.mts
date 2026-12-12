import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { runCli } from '../../../src/cli/run.mts';
import { caseLabel } from '../../../src/domain/casing.mts';
import { toBytes, toText } from '../../../src/domain/text.mts';
import type { FileSystem } from '../../../src/ports/file-system.mts';
import { contractRuntime, CLI_DIR as DIR } from '../../support/contract.mts';
import { type Call, ok, scriptedRunner } from '../../support/fakes.mts';
import type { FakeRuntime } from '../../support/runtime.mts';

const EMULATOR = 'List of devices attached\nemulator-5554\tdevice\n';
const PHONE = `${EMULATOR}35151FDH\tdevice\n`;

type DeviceState = {
  fs: FileSystem | null;
  devices: string;
  passing: RegExp;
  /** What `git status --porcelain` prints: empty for a clean working tree. */
  changes: string;
  /** Whether a failing flow leaves debug output, as Maestro does under its testcase's name. */
  leavesOutput: boolean;
  /** A text each flow matches only in another case, as its log records; null for none. */
  caseDiffers: string | null;
};

/**
 * adb lists the devices and reads every animation scale as 1; git is at commit abc123;
 * maestro passes the flows `passing` names and fails the rest.
 */
const adbAnswer = (state: DeviceState, args: readonly string[]): string => {
  if (args.includes('devices')) return state.devices;
  return args.includes('get') ? '1\n' : '';
};

const gitAnswer = (state: DeviceState, args: readonly string[]): string =>
  args[0] === 'rev-parse' ? 'abc123def456\n' : state.changes;

/** A testcase's name, which names the folder of its output: the file, without its slashes. */
const nameOf = (file: string): string => file.split('/').join('_');

/** The testcase maestro would report for the flow, as `passing` says. */
const testcase = (state: DeviceState, file: string): string =>
  state.passing.test(file)
    ? `<testcase name="${nameOf(file)}" file="${file}" status="SUCCESS"/>`
    : `<testcase name="${nameOf(file)}" file="${file}" status="ERROR"><failure>Assertion is false</failure></testcase>`;

/** Each flow's log, recording the text it matched only in another case, when there is one. */
const writeCaseLogs = async (state: DeviceState, debug: string, flows: readonly string[]) => {
  const text = state.caseDiffers;
  if (text === null) return;
  for (const file of flows)
    await state.fs?.write(
      `${debug}/run/${nameOf(file)}/logs/maestro.log`,
      toBytes(`18:53:27.773 [ INFO] runCommands: ${caseLabel(text)} COMPLETED\n`),
    );
};

/** Writes the JUnit report maestro would, and a failing flow's screenshot when asked. */
const maestroAnswer = async (state: DeviceState, args: readonly string[]) => {
  const output = args[args.indexOf('--output') + 1] ?? '';
  const debug = args[args.indexOf('--test-output-dir') + 1] ?? '';
  const flows = args.slice(args.indexOf('--test-output-dir') + 2);
  await state.fs?.write(
    output,
    toBytes(`<testsuites>${flows.map((file) => testcase(state, file)).join('')}</testsuites>`),
  );
  const failing = flows.filter((file) => state.leavesOutput && !state.passing.test(file));
  for (const file of failing)
    await state.fs?.write(`${debug}/run/${nameOf(file)}/screenshots/s.png`, new Uint8Array());
  await writeCaseLogs(state, debug, flows);
  return ok();
};

const deviceRunner = (state: DeviceState) =>
  scriptedRunner(async ({ command, args }: Call) => {
    if (command === 'adb') return ok(adbAnswer(state, args));
    if (command === 'git') return ok(gitAnswer(state, args));
    return maestroAnswer(state, args);
  });

const setUp = async (contract: Record<string, unknown> = {}, devices = EMULATOR, passing = /./) => {
  const state: DeviceState = {
    fs: null,
    devices,
    passing,
    changes: '',
    leavesOutput: false,
    caseDiffers: null,
  };
  const runner = deviceRunner(state);
  const { runtime } = await contractRuntime(
    { run: { env: { APP_ID: 'com.example' } }, ...contract },
    runner,
  );
  state.fs = runtime.fs;
  return { runtime, runner, state };
};

const cli = (runtime: FakeRuntime, ...argv: string[]) =>
  runCli([...argv, '--config', 'user-stories/c.mts'], runtime);

const messages = (runtime: FakeRuntime) => runtime.logger.lines.map(([, message]) => message);

const maestroCall = (runner: { calls: Call[] }) =>
  runner.calls.find((call) => call.command === 'maestro');

describe('run command', () => {
  it('warns about text a flow matched only in another case, and keeps it in run.json', async () => {
    const { runtime, state } = await setUp();
    state.caseDiffers = 'Always Hide Balance';
    assert.equal(await cli(runtime, 'compile'), 0);
    assert.equal(await cli(runtime, 'run'), 0);
    const warning =
      'settings-044--a-trial-account-has-no-login-methods-group: Always Hide Balance is on screen only in another case: matched ignoring case';
    assert.ok(messages(runtime).includes(warning));
    const report = JSON.parse(
      toText(runtime.fs.files.get(`${DIR}/reports/run.json`) ?? new Uint8Array()),
    );
    assert.deepEqual(report.variants[0].warnings, [
      'Always Hide Balance is on screen only in another case: matched ignoring case',
    ]);
  });

  it('runs the committed ready flows, warns about the device-only ones and writes run.json', async () => {
    const { runtime, runner } = await setUp();
    assert.equal(await cli(runtime, 'compile'), 0);
    assert.equal(await cli(runtime, 'run'), 0);
    const call = maestroCall(runner);
    assert.deepEqual(call?.args.slice(0, 3), ['test', '-e', 'APP_ID=com.example']);
    assert.deepEqual(call?.args.slice(-1), [
      '/repo/flows/settings/settings-044--a-trial-account-has-no-login-methods-group.yaml',
    ]);
    const lines = messages(runtime);
    assert.ok(lines.includes('running 1 flows on the device'));
    assert.equal(
      lines.filter((line) => line.startsWith('WARNING: 1 device-only variant(s) skipped')).length,
      2,
    );
    assert.ok(lines.includes('1 green, 0 red; not run: 29 pending, 1 blocked'));
    const report = JSON.parse(
      toText(runtime.fs.files.get(`${DIR}/reports/run.json`) ?? new Uint8Array()),
    );
    assert.equal(report.formatVersion, 1);
    assert.deepEqual(report.variants, [
      {
        id: 'settings-044--a-trial-account-has-no-login-methods-group',
        status: 'green',
        reason: '',
        retried: false,
        artifacts: null,
        warnings: [],
      },
    ]);
    assert.equal(report.deviceSkipped.length, 1);
  });

  it('says nothing was left out when every variant of the stories asked for ran', async () => {
    const { runtime } = await setUp();
    await cli(runtime, 'compile');
    assert.equal(await cli(runtime, 'run', '--id', 'settings-044'), 0);
    assert.equal(messages(runtime).at(-1), '1 green, 0 red');
  });

  it('turns the device’s animations off for the run and back on after', async () => {
    const { runtime, runner } = await setUp();
    await cli(runtime, 'compile');
    await cli(runtime, 'run', '--device', 'emulator-5554');
    const puts = runner.calls
      .filter((call) => call.command === 'adb' && call.args.includes('put'))
      .map((call) => call.args.join(' '));
    assert.deepEqual(puts, [
      '-s emulator-5554 shell settings put global window_animation_scale 0',
      '-s emulator-5554 shell settings put global transition_animation_scale 0',
      '-s emulator-5554 shell settings put global animator_duration_scale 0',
      '-s emulator-5554 shell settings put global window_animation_scale 1',
      '-s emulator-5554 shell settings put global transition_animation_scale 1',
      '-s emulator-5554 shell settings put global animator_duration_scale 1',
    ]);
  });

  it('keeps each run in the history, and calls a variant flaky that passed and failed at one commit', async () => {
    const { runtime, state } = await setUp();
    await cli(runtime, 'compile');
    assert.equal(await cli(runtime, 'run'), 0);
    state.passing = /^$/;
    assert.equal(await cli(runtime, 'run'), 1);
    const lines = messages(runtime);
    assert.ok(
      lines.some((line) =>
        /^flaky: settings-044--.* passed 1 and failed 1 times at abc123def; last: Assertion is false$/.test(
          line,
        ),
      ),
    );
    const history = JSON.parse(
      toText(runtime.fs.files.get(`${DIR}/reports/run-history.json`) ?? new Uint8Array()),
    );
    const [entries] = Object.values(history.variants) as {
      commit: string;
      status: string;
      at: string;
    }[][];
    assert.deepEqual(
      entries?.map((entry) => [entry.commit, entry.status, entry.at]),
      [
        ['abc123def456', 'green', '2026-12-11T12:00:00.000Z'],
        ['abc123def456', 'red', '2026-12-11T12:00:00.000Z'],
      ],
    );
    const report = JSON.parse(
      toText(runtime.fs.files.get(`${DIR}/reports/run.json`) ?? new Uint8Array()),
    );
    assert.equal(report.flaky.length, 1);
    assert.equal(report.variants[0].retried, false);
  });

  it('never judges runs from a working tree with changes', async () => {
    const { runtime, state } = await setUp();
    state.changes = ' M app/x.ts\n';
    await cli(runtime, 'compile');
    await cli(runtime, 'run');
    state.passing = /^$/;
    await cli(runtime, 'run');
    assert.ok(!messages(runtime).some((line) => line.startsWith('flaky:')));
  });

  it('says which flows ran again after the device failed them', async () => {
    const { runtime, runner, state } = await setUp();
    await cli(runtime, 'compile');
    let first = true;
    const original = runner.run.bind(runner);
    runner.run = async (command, args, options) => {
      if (command === 'maestro' && first) {
        first = false;
        const output = args[args.indexOf('--output') + 1] ?? '';
        const file = args.at(-1) ?? '';
        await state.fs?.write(
          output,
          toBytes(
            `<testsuites><testcase file="${file}" status="ERROR"><failure>device offline</failure></testcase></testsuites>`,
          ),
        );
        return ok();
      }
      return original(command, args, options);
    };
    assert.equal(await cli(runtime, 'run'), 0);
    assert.ok(
      messages(runtime).some((line) =>
        line.startsWith('ran again after the device or runner failed: settings-044--'),
      ),
    );
  });

  it('keeps what a red flow left, names where, and empties the folder on the next run', async () => {
    const { runtime, state } = await setUp();
    await cli(runtime, 'compile');
    const stale = `${DIR}/reports/run-artifacts/old/logs/maestro.log`;
    await runtime.fs.write(stale, toBytes('old'));
    state.passing = /^$/;
    state.leavesOutput = true;
    assert.equal(await cli(runtime, 'run'), 1);
    const kept = `${DIR}/reports/run-artifacts/settings-044--a-trial-account-has-no-login-methods-group`;
    assert.ok(messages(runtime).some((line) => line.endsWith(`(screenshots and log: ${kept})`)));
    assert.ok(runtime.fs.files.has(`${kept}/screenshots/s.png`));
    assert.ok(!runtime.fs.files.has(stale));
  });

  it('fails on a red flow, naming it and why', async () => {
    const { runtime } = await setUp({}, EMULATOR, /^$/);
    await cli(runtime, 'compile');
    assert.equal(await cli(runtime, 'run'), 1);
    const lines = messages(runtime);
    assert.ok(lines.some((line) => /^red: settings-044--.*: Assertion is false$/.test(line)));
    assert.match(lines.at(-1) ?? '', /^1 flows red \(\/repo\/user-stories\/reports\/run\.json\)$/);
  });

  it('runs the device-only flows too on a physical device, on the device asked for', async () => {
    const { runtime, runner } = await setUp({}, PHONE);
    await cli(runtime, 'compile');
    assert.equal(await cli(runtime, 'run', '--device', '35151FDH'), 0);
    const call = maestroCall(runner);
    assert.deepEqual(call?.args.slice(0, 2), ['--device', '35151FDH']);
    assert.ok(messages(runtime).includes('running 2 flows on the device'));
    assert.ok(!messages(runtime).some((line) => line.startsWith('WARNING')));
  });

  it('refuses committed flows that are not what compile writes', async () => {
    const { runtime } = await setUp();
    assert.equal(await cli(runtime, 'run'), 1);
    assert.match(messages(runtime).at(-1) ?? '', /is not what compile writes: run compile first$/);
    await cli(runtime, 'compile');
    const flow = [...runtime.fs.files.keys()].find((file) => file.includes('settings-044')) ?? '';
    runtime.fs.files.set(flow, toBytes('edited'));
    assert.equal(await cli(runtime, 'run'), 1);
  });

  it('passes on the environment the config names, and needs each one set', async () => {
    const { runtime, runner } = await setUp({ run: { passEnv: ['STORY_FIXTURES_URL'] } });
    await cli(runtime, 'compile');
    assert.equal(await cli(runtime, 'run'), 1);
    assert.match(messages(runtime).at(-1) ?? '', /STORY_FIXTURES_URL must be set to run the flows/);
    const withEnv = {
      ...runtime,
      env: { STORY_FIXTURES_URL: 'http://127.0.0.1:9', ANDROID_SERIAL: 'emulator-5554' },
    };
    assert.equal(await cli(withEnv, 'run'), 0);
    assert.deepEqual(maestroCall(runner)?.args.slice(0, 5), [
      '--device',
      'emulator-5554',
      'test',
      '-e',
      'STORY_FIXTURES_URL=http://127.0.0.1:9',
    ]);
  });

  it('has the flows say which story they are when the run collects coverage', async () => {
    const { runtime, runner } = await setUp();
    await cli(runtime, 'compile');
    assert.equal(await cli(runtime, 'run', '--coverage'), 0);
    assert.ok(maestroCall(runner)?.args.includes('STORY_COVERAGE=1'));
  });

  it('runs freshly emitted flows in runtime mode', async () => {
    const { runtime, runner } = await setUp();
    assert.equal(await cli(runtime, 'run', '--runtime'), 0);
    assert.match(
      maestroCall(runner)?.args.at(-1) ?? '',
      /^\/tmp\/story-contract-run-\d+\/settings\//,
    );
  });
});
