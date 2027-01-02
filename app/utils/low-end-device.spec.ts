import { it } from '@jest/globals';

const GB = 1024 ** 3;

type Device = { os: 'android' | 'ios'; memory: number; lowRam?: boolean };

/** The threshold is picked and the answer cached when the module loads: a fresh copy
 *  per device. */
const loadFor = ({ os, memory, lowRam = false }: Device) => {
  let isLowEndDevice: (() => boolean) | undefined;
  jest.isolateModules(() => {
    jest.doMock('react-native', () => ({ Platform: { OS: os } }));
    jest.doMock('react-native-device-info', () => ({
      getTotalMemorySync: () => memory,
      isLowRamDevice: () => lowRam,
    }));
    isLowEndDevice = jest.requireActual('@app/utils/low-end-device').isLowEndDevice;
  });
  if (!isLowEndDevice) throw new Error('low-end-device did not load');
  return isLowEndDevice;
};

describe('isLowEndDevice', () => {
  it.each([
    ['an Android phone under 4 GB', { os: 'android', memory: 3 * GB }, true],
    ['an Android phone with 4 GB', { os: 'android', memory: 4 * GB }, false],
    ['an Android Go phone', { os: 'android', memory: 8 * GB, lowRam: true }, true],
    ['an iPhone under 3 GB', { os: 'ios', memory: 2 * GB }, true],
    ['an iPhone with 3 GB', { os: 'ios', memory: 3 * GB }, false],
    ["a phone that can't report its memory", { os: 'android', memory: -1 }, false],
  ] as const)('%s → %s', (_name, device, expected) => {
    expect(loadFor(device)()).toBe(expected);
  });

  it('reads nothing worse than false when the native module throws', () => {
    let isLowEndDevice: (() => boolean) | undefined;
    jest.isolateModules(() => {
      jest.doMock('react-native-device-info', () => ({
        getTotalMemorySync: () => {
          throw new Error('no native module');
        },
        isLowRamDevice: () => false,
      }));
      isLowEndDevice = jest.requireActual('@app/utils/low-end-device').isLowEndDevice;
    });
    expect(isLowEndDevice?.()).toBe(false);
  });
});
