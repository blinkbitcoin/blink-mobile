import type { DeviceProbe } from '../ports/device-probe.mts';
import type { ProcessRunner } from '../ports/process-runner.mts';

/*
 * An attached Android device that is not an emulator, as `adb devices` lists it: a line
 * `<serial>\tdevice` whose serial is not `emulator-<port>`. No adb, or adb failing, is no device.
 */

const ATTACHED = /^(\S+)\tdevice$/;

const isPhysical = (line: string): boolean => {
  const serial = ATTACHED.exec(line.trim())?.[1];
  return serial !== undefined && !serial.startsWith('emulator-');
};

export const adbDeviceProbe = (runner: ProcessRunner): DeviceProbe => ({
  hasPhysicalDevice: async () => {
    const { code, stdout } = await runner.run('adb', ['devices']);
    return code === 0 && stdout.split('\n').some(isPhysical);
  },
});
