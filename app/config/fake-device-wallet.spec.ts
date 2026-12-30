import {
  FAKE_DEVICE_WALLET_MODES,
  FakeDeviceWalletMode,
  getFakeDeviceWalletMode,
  resetFakeDeviceWalletModeForTests,
  setFakeDeviceWalletMode,
  useFakeDeviceWalletMode,
} from '@app/config/fake-device-wallet';
import { act, renderHook } from '@testing-library/react-native';

const globals = global as unknown as { __DEV__: boolean };

describe('fake device wallet', () => {
  beforeEach(() => {
    resetFakeDeviceWalletModeForTests();
    globals.__DEV__ = true;
  });

  afterAll(() => {
    globals.__DEV__ = true;
  });

  it('starts off', () => {
    expect(getFakeDeviceWalletMode()).toBe(FakeDeviceWalletMode.Off);
  });

  it('offers every way the wallet can answer', () => {
    expect(FAKE_DEVICE_WALLET_MODES).toEqual([
      FakeDeviceWalletMode.Off,
      FakeDeviceWalletMode.Adds,
      FakeDeviceWalletMode.Cancels,
      FakeDeviceWalletMode.Fails,
    ]);
  });

  it('answers as the switch says, and tells the screen', async () => {
    const { result } = await renderHook(() => useFakeDeviceWalletMode());

    await act(() => setFakeDeviceWalletMode(FakeDeviceWalletMode.Cancels));

    expect(getFakeDeviceWalletMode()).toBe(FakeDeviceWalletMode.Cancels);
    expect(result.current).toBe(FakeDeviceWalletMode.Cancels);
  });

  it('never stands in for the wallet in a release build, whatever the switch held', () => {
    setFakeDeviceWalletMode(FakeDeviceWalletMode.Adds);
    globals.__DEV__ = false;

    setFakeDeviceWalletMode(FakeDeviceWalletMode.Fails);

    expect(getFakeDeviceWalletMode()).toBe(FakeDeviceWalletMode.Off);
    globals.__DEV__ = true;
    expect(getFakeDeviceWalletMode()).toBe(FakeDeviceWalletMode.Adds);
  });
});
