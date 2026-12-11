import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { adbDevicePreparer } from '../../../src/adapters/adb-device-preparer.mts';
import { failed, ok, scriptedRunner } from '../../support/fakes.mts';

describe('adbDevicePreparer', () => {
  it('turns animations off and puts back what they were, a scale never set as 1', async () => {
    const reads: Record<string, string> = {
      window_animation_scale: '0.5\n',
      transition_animation_scale: 'null\n',
      animator_duration_scale: '1.0\n',
    };
    const runner = scriptedRunner(({ args }) =>
      ok(args.includes('get') ? (reads[String(args.at(-1))] ?? '') : ''),
    );
    const restore = await adbDevicePreparer(runner, null).prepare();
    await restore();
    const puts = runner.calls
      .filter((call) => call.args.includes('put'))
      .map((call) => call.args.join(' '));
    assert.deepEqual(puts, [
      'shell settings put global window_animation_scale 0',
      'shell settings put global transition_animation_scale 0',
      'shell settings put global animator_duration_scale 0',
      'shell settings put global window_animation_scale 0.5',
      'shell settings put global transition_animation_scale 1',
      'shell settings put global animator_duration_scale 1.0',
    ]);
  });

  it('leaves a device adb cannot reach as it is', async () => {
    const runner = scriptedRunner(() => failed('no device'));
    const restore = await adbDevicePreparer(runner, 'emulator-5554').prepare();
    await restore();
    assert.ok(runner.calls.every((call) => call.args.includes('get')));
    assert.deepEqual(runner.calls[0]?.args.slice(0, 2), ['-s', 'emulator-5554']);
  });
});
