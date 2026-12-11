import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { adbDeviceProbe } from '../../../src/adapters/adb-device-probe.mts';
import { failed, ok, scriptedRunner } from '../../support/fakes.mts';

const probe = (stdout: string, code = 0) =>
  adbDeviceProbe(scriptedRunner(() => (code === 0 ? ok(stdout) : failed('no adb', code))));

const LISTED = 'List of devices attached\n';

describe('adbDeviceProbe', () => {
  it('finds an attached device that is not an emulator', async () => {
    assert.equal(
      await probe(`${LISTED}emulator-5554\tdevice\n35151FDH\tdevice\n`).hasPhysicalDevice(),
      true,
    );
  });

  it('finds none among emulators, offline or unauthorized devices, or without adb', async () => {
    assert.equal(await probe(`${LISTED}emulator-5554\tdevice\n`).hasPhysicalDevice(), false);
    assert.equal(
      await probe(`${LISTED}35151FDH\toffline\n35151FDI\tunauthorized\n`).hasPhysicalDevice(),
      false,
    );
    assert.equal(await probe('', 127).hasPhysicalDevice(), false);
  });

  it('asks adb for its devices', async () => {
    const runner = scriptedRunner(() => ok(LISTED));
    await adbDeviceProbe(runner).hasPhysicalDevice();
    assert.deepEqual(runner.calls, [{ command: 'adb', args: ['devices'] }]);
  });
});
