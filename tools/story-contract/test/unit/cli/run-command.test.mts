import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { runCli } from '../../../src/cli/run.mts';
import { toBytes, toText } from '../../../src/domain/text.mts';
import type { FileSystem } from '../../../src/ports/file-system.mts';
import { contractRuntime, CLI_DIR as DIR } from '../../support/contract.mts';
import { type Call, ok, scriptedRunner } from '../../support/fakes.mts';
import type { FakeRuntime } from '../../support/runtime.mts';

const EMULATOR = 'List of devices attached\nemulator-5554\tdevice\n';
const PHONE = `${EMULATOR}35151FDH\tdevice\n`;

/** adb lists the devices; maestro passes the flows `passing` names and fails the rest. */
const deviceRunner = (state: { fs: FileSystem | null; devices: string; passing: RegExp }) =>
  scriptedRunner(async ({ command, args }: Call) => {
    if (command === 'adb') return ok(state.devices);
    const output = args[args.indexOf('--output') + 1] ?? '';
    const flows = args.slice(args.indexOf('--output') + 2);
    const cases = flows.map((file) =>
      state.passing.test(file)
        ? `<testcase file="${file}" status="SUCCESS"/>`
        : `<testcase file="${file}" status="ERROR"><failure>Assertion is false</failure></testcase>`,
    );
    await state.fs?.write(output, toBytes(`<testsuites>${cases.join('')}</testsuites>`));
    return ok();
  });

const setUp = async (contract: Record<string, unknown> = {}, devices = EMULATOR, passing = /./) => {
  const state = { fs: null as FileSystem | null, devices, passing };
  const runner = deviceRunner(state);
  const { runtime } = await contractRuntime(
    { run: { env: { APP_ID: 'com.example' } }, ...contract },
    runner,
  );
  state.fs = runtime.fs;
  return { runtime, runner };
};

const cli = (runtime: FakeRuntime, ...argv: string[]) =>
  runCli([...argv, '--config', 'user-stories/c.mts'], runtime);

const messages = (runtime: FakeRuntime) => runtime.logger.lines.map(([, message]) => message);

const maestroCall = (runner: { calls: Call[] }) =>
  runner.calls.find((call) => call.command === 'maestro');

describe('run command', () => {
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

  it('runs freshly emitted flows in runtime mode', async () => {
    const { runtime, runner } = await setUp();
    assert.equal(await cli(runtime, 'run', '--runtime'), 0);
    assert.match(
      maestroCall(runner)?.args.at(-1) ?? '',
      /^\/tmp\/story-contract-run-\d+\/settings\//,
    );
  });
});
