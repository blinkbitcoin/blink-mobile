import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { maestroCliRunner, parseJunit } from '../../../src/adapters/maestro-cli-runner.mts';
import { caseLabel } from '../../../src/domain/casing.mts';
import { failed, memoryFileSystem, ok, scriptedRunner } from '../../support/fakes.mts';

const JUNIT = `<?xml version='1.0' encoding='UTF-8'?>
<testsuites>
  <testsuite name="Test Suite" tests="3" failures="1">
    <testcase id="send-001: Pay" name="send-001: Pay" file="flows/custodial/send/send-001--pay.yaml" time="1" status="SUCCESS">
      <properties><property name="tags" value="story"/></properties>
    </testcase>
    <testcase id="send-002: Refund" name="send-002: Refund" file="/abs/send-002--refund.yaml" status="ERROR">
      <failure>Assertion is false: &quot;Refund &amp; more&quot; is visible
	at maestro.Orchestra.run(Orchestra.kt:1)</failure>
    </testcase>
    <testcase id="send-003: Empty" name="send-003: Empty" file="flows/send-003.yaml" status="ERROR"/>
    <testcase id="send-004: Died" name="send-004: Died" file="flows/send-004.yaml" status="ERROR">
      <failure>maestro.android.DeviceServerDiedException: Device server died during 'viewHierarchy'
	at maestro.android.AndroidDeviceConnection.onGrpcDeath(AndroidDeviceConnection.kt:319)
Caused by: io.grpc.StatusRuntimeException: UNAVAILABLE</failure>
    </testcase>
    <testcase id="no file" name="no file" status="SUCCESS"/>
  </testsuite>
</testsuites>
`;

describe('parseJunit', () => {
  it('reads each testcase’s verdict by its flow file, a failure by its first line', () => {
    assert.deepEqual(
      [...parseJunit(JUNIT, '/repo')],
      [
        [
          '/repo/flows/custodial/send/send-001--pay.yaml',
          { passed: true, message: '', infrastructure: false },
        ],
        [
          '/abs/send-002--refund.yaml',
          {
            passed: false,
            message: 'Assertion is false: "Refund & more" is visible',
            infrastructure: false,
          },
        ],
        ['/repo/flows/send-003.yaml', { passed: false, message: '', infrastructure: false }],
        [
          '/repo/flows/send-004.yaml',
          {
            passed: false,
            message:
              "maestro.android.DeviceServerDiedException: Device server died during 'viewHierarchy'",
            infrastructure: true,
          },
        ],
      ],
    );
  });
});

const OPTIONS = {
  command: 'maestro',
  env: { APP_ID: 'com.example', STORY_FIXTURES_URL: 'http://127.0.0.1:9' },
  cwd: '/repo',
  artifacts: null,
};

const UNKNOWN = (name: string, file: string) =>
  `<testcase id="${name}" name="${name}" file="${file}" status="ERROR"><failure>Unknown error</failure></testcase>`;

const LOG_LINE = (failure: string) =>
  `19:51:37.591 [ERROR] maestro.orchestra.Orchestra.executeCommands: [Command execution] CommandFailed: ${failure}\n`;

/** Maestro's log line for a labelled command: run, or skipped as its condition was false. */
const ran = (label: string, state: string) =>
  `18:53:27.773 [ INFO] maestro.cli.runner.MaestroCommandRunner.runCommands$lambda$2: ${label} ${state}\n`;

describe('parseJunit with the flows’ logs', () => {
  it('warns about each text a flow matched only in another case, passed or not', () => {
    const xml = `<testsuites><testcase id="a-1: A" name="a-1: A" file="a.yaml" status="SUCCESS"/>${UNKNOWN('b-1: B', 'b.yaml')}<testcase id="c-1: C" name="c-1: C" file="c.yaml" status="SUCCESS"/></testsuites>`;
    const logs = new Map([
      [
        'a-1: A',
        ran(caseLabel('Always Hide Balance'), 'COMPLETED') +
          ran(caseLabel('Always Hide Balance'), 'COMPLETED') +
          ran(caseLabel('Send'), 'SKIPPED') +
          ran(caseLabel('say "hi"'), 'COMPLETED'),
      ],
      ['b-1: B', ran(caseLabel('Next'), 'COMPLETED') + LOG_LINE('Element not found: Pay')],
      ['c-1: C', ran(caseLabel('Send'), 'SKIPPED')],
    ]);
    assert.deepEqual(
      [...parseJunit(xml, '/repo', logs).values()].map((verdict) => verdict.warnings),
      [
        [
          'Always Hide Balance is on screen only in another case: matched ignoring case',
          'say "hi" is on screen only in another case: matched ignoring case',
        ],
        ['Next is on screen only in another case: matched ignoring case'],
        undefined,
      ],
    );
  });

  it('takes what failed from the log when the report says only "Unknown error"', () => {
    const xml = `<testsuites>${UNKNOWN('a-1: Down', 'a.yaml')}${UNKNOWN('b-1: Refused', 'b.yaml')}${UNKNOWN('c-1: Silent', 'c.yaml')}</testsuites>`;
    const logs = new Map([
      [
        'a-1: Down',
        LOG_LINE('Element not found: Text matching regex: Home') +
          LOG_LINE(
            "Command failed (host:transport:emulator-5554): device 'emulator-5554' not found",
          ),
      ],
      ['b-1: Refused', LOG_LINE('Error: story fixture "dev-switch" failed (400): {"error":"x"}')],
      ['c-1: Silent', '19:51:37.591 [DEBUG] nothing failed here\n'],
    ]);
    assert.deepEqual(
      [...parseJunit(xml, '/repo', logs).values()],
      [
        {
          passed: false,
          message:
            "Command failed (host:transport:emulator-5554): device 'emulator-5554' not found",
          infrastructure: true,
        },
        {
          passed: false,
          message: 'Error: story fixture "dev-switch" failed (400): {"error":"x"}',
          infrastructure: false,
        },
        { passed: false, message: 'Unknown error', infrastructure: false },
      ],
    );
  });

  it('counts a device offline, still authorizing, or a dropped connection as the device’s', () => {
    for (const failure of [
      'Command failed (host:transport:emulator-5554): device offline',
      'Command failed (host:transport:emulator-5554): device still authorizing',
    ]) {
      const xml = `<testsuites>${UNKNOWN('a: A', 'a.yaml')}</testsuites>`;
      const [verdict] = parseJunit(xml, '/repo', new Map([['a: A', LOG_LINE(failure)]])).values();
      assert.equal(verdict?.infrastructure, true, failure);
    }
  });
});

describe('maestroCliRunner', () => {
  it('runs every flow in one maestro test and answers the verdicts by variant name', async () => {
    const fs = memoryFileSystem();
    const runner = scriptedRunner(async ({ args }) => {
      const report = args[args.indexOf('--output') + 1] ?? '';
      await fs.write(report, new TextEncoder().encode(JUNIT));
      return failed('1 flow failed');
    });
    const verdicts = await maestroCliRunner({
      ...OPTIONS,
      runner,
      fs,
      device: 'emulator-5554',
    }).run([
      { name: 'custodial/send-001--pay', file: 'flows/custodial/send/send-001--pay.yaml' },
      { name: 'send-002--refund', file: '/abs/send-002--refund.yaml' },
      { name: 'send-009--missing', file: 'flows/send-009.yaml' },
    ]);
    assert.deepEqual([...verdicts.keys()], ['custodial/send-001--pay', 'send-002--refund']);
    assert.equal(verdicts.get('send-002--refund')?.passed, false);
    const [call] = runner.calls;
    assert.equal(call?.command, 'maestro');
    assert.deepEqual(call?.args, [
      '--device',
      'emulator-5554',
      'test',
      '-e',
      'APP_ID=com.example',
      '-e',
      'STORY_FIXTURES_URL=http://127.0.0.1:9',
      '--format',
      'junit',
      '--output',
      '/tmp/story-contract-maestro-1/report.xml',
      '--test-output-dir',
      '/tmp/story-contract-maestro-1/debug',
      'flows/custodial/send/send-001--pay.yaml',
      '/abs/send-002--refund.yaml',
      'flows/send-009.yaml',
    ]);
    assert.deepEqual(call?.options, { cwd: '/repo' });
    assert.deepEqual(fs.removedTempDirs, ['/tmp/story-contract-maestro-1']);
  });

  it('reads the flows’ logs Maestro wrote, and keeps a failed flow’s output under its name', async () => {
    const fs = memoryFileSystem();
    const runner = scriptedRunner(async ({ args }) => {
      const report = args[args.indexOf('--output') + 1] ?? '';
      const debug = args[args.indexOf('--test-output-dir') + 1] ?? '';
      await fs.write(
        report,
        new TextEncoder().encode(`<testsuites>${UNKNOWN('a-1: A', 'a.yaml')}</testsuites>`),
      );
      await fs.write(
        `${debug}/2026-12-11_195551/a-1: A/logs/maestro.log`,
        new TextEncoder().encode(
          LOG_LINE('Command failed (host:transport:emulator-5554): device offline'),
        ),
      );
      await fs.write(`${debug}/2026-12-11_195551/a-1: A/screenshots/x.png`, new Uint8Array());
      return failed('1 flow failed');
    });
    const verdicts = await maestroCliRunner({
      ...OPTIONS,
      runner,
      fs,
      device: null,
      artifacts: '/kept',
    }).run([{ name: 'custodial/a', file: 'a.yaml' }]);
    assert.deepEqual(verdicts.get('custodial/a'), {
      passed: false,
      message: 'Command failed (host:transport:emulator-5554): device offline',
      infrastructure: true,
      artifacts: '/kept/custodial/a',
    });
    assert.ok(fs.files.has('/kept/custodial/a/logs/maestro.log'));
    assert.ok(fs.files.has('/kept/custodial/a/screenshots/x.png'));
  });

  it('lets Maestro pick the device, and fails when it writes no report', async () => {
    const fs = memoryFileSystem();
    const runner = scriptedRunner(() => failed('  Flow path does not exist  ', 1));
    await assert.rejects(
      maestroCliRunner({ ...OPTIONS, runner, fs, device: null }).run([
        { name: 'a', file: 'a.yaml' },
      ]),
      /maestro wrote no report \(exit 1\): Flow path does not exist$/,
    );
    assert.equal(runner.calls[0]?.args[0], 'test');
    assert.deepEqual(fs.removedTempDirs, ['/tmp/story-contract-maestro-1']);
    const silent = scriptedRunner(() => ok());
    await assert.rejects(
      maestroCliRunner({ ...OPTIONS, runner: silent, fs, device: null }).run([]),
      /wrote no report \(exit 0\): $/,
    );
  });
});
