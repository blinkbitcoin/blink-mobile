import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { maestroCliRunner, parseJunit } from '../../../src/adapters/maestro-cli-runner.mts';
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
    <testcase id="no file" name="no file" status="SUCCESS"/>
  </testsuite>
</testsuites>
`;

describe('parseJunit', () => {
  it('reads each testcase’s verdict by its flow file, a failure by its first line', () => {
    assert.deepEqual(
      [...parseJunit(JUNIT, '/repo')],
      [
        ['/repo/flows/custodial/send/send-001--pay.yaml', { passed: true, message: '' }],
        [
          '/abs/send-002--refund.yaml',
          { passed: false, message: 'Assertion is false: "Refund & more" is visible' },
        ],
        ['/repo/flows/send-003.yaml', { passed: false, message: '' }],
      ],
    );
  });
});

const OPTIONS = {
  command: 'maestro',
  env: { APP_ID: 'com.example', STORY_FIXTURES_URL: 'http://127.0.0.1:9' },
  cwd: '/repo',
};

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
      'flows/custodial/send/send-001--pay.yaml',
      '/abs/send-002--refund.yaml',
      'flows/send-009.yaml',
    ]);
    assert.deepEqual(call?.options, { cwd: '/repo' });
    assert.deepEqual(fs.removedTempDirs, ['/tmp/story-contract-maestro-1']);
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
