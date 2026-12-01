import { GALOY_INSTANCES, type GaloyInstance } from '@app/config';
import { useAppConfig } from '@app/hooks/use-app-config';
import { act, renderHook } from '@testing-library/react-native';

type MockState = { galoyAuthToken: string; galoyInstance: { id: string } } & Record<
  string,
  unknown
>;

let mockPersistentState: MockState;
const mockUpdateState = jest.fn();

jest.mock('@app/store/persistent-state', () => ({
  usePersistentStateContext: () => ({
    persistentState: mockPersistentState,
    updateState: mockUpdateState,
  }),
}));

type Updater = (state: MockState | undefined) => MockState | undefined;

const lastUpdater = (): Updater =>
  mockUpdateState.mock.calls[mockUpdateState.mock.calls.length - 1][0];

const stagingInstance = GALOY_INSTANCES[1] as GaloyInstance;

describe('useAppConfig', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPersistentState = {
      galoyAuthToken: 'token-a',
      galoyInstance: { id: 'Main' },
      schemaVersion: 7,
    };
  });

  it('exposes the saved token and the resolved galoy instance', async () => {
    const { result } = await renderHook(() => useAppConfig());

    expect(result.current.appConfig.token).toBe('token-a');
    expect(result.current.appConfig.galoyInstance).toBe(GALOY_INSTANCES[0]);
  });

  it('resolves a non-default instance id to its full instance', async () => {
    mockPersistentState.galoyInstance = { id: 'Staging' };

    const { result } = await renderHook(() => useAppConfig());

    expect(result.current.appConfig.galoyInstance).toBe(GALOY_INSTANCES[1]);
  });

  it('keeps the same appConfig object while token and instance are unchanged', async () => {
    const { result, rerender } = await renderHook(() => useAppConfig());
    const first = result.current.appConfig;

    mockPersistentState = { ...mockPersistentState, schemaVersion: 8 };
    rerender({});

    expect(result.current.appConfig).toBe(first);
  });

  it('setGaloyInstance writes the new instance into the existing state', async () => {
    const { result } = await renderHook(() => useAppConfig());

    await act(() => result.current.setGaloyInstance(stagingInstance));

    expect(mockUpdateState).toHaveBeenCalledTimes(1);
    const prev = { galoyAuthToken: 't', galoyInstance: { id: 'Main' }, other: 1 };
    expect(lastUpdater()(prev)).toEqual({
      galoyAuthToken: 't',
      galoyInstance: stagingInstance,
      other: 1,
    });
  });

  it('setGaloyInstance leaves a missing state as undefined', async () => {
    const { result } = await renderHook(() => useAppConfig());

    await act(() => result.current.setGaloyInstance(stagingInstance));

    expect(lastUpdater()(undefined)).toBeUndefined();
  });

  it('saveToken writes the token into the existing state', async () => {
    const { result } = await renderHook(() => useAppConfig());

    await act(async () => {
      await result.current.saveToken('token-b');
    });

    const prev = { galoyAuthToken: 'old', galoyInstance: { id: 'Main' } };
    expect(lastUpdater()(prev)).toEqual({
      galoyAuthToken: 'token-b',
      galoyInstance: { id: 'Main' },
    });
    expect(lastUpdater()(undefined)).toBeUndefined();
  });

  it('saveTokenAndInstance writes both the token and the instance', async () => {
    const { result } = await renderHook(() => useAppConfig());

    await act(async () => {
      await result.current.saveTokenAndInstance({
        token: 'token-c',
        instance: stagingInstance,
      });
    });

    const prev = { galoyAuthToken: 'old', galoyInstance: { id: 'Main' }, keep: true };
    expect(lastUpdater()(prev)).toEqual({
      galoyAuthToken: 'token-c',
      galoyInstance: stagingInstance,
      keep: true,
    });
    expect(lastUpdater()(undefined)).toBeUndefined();
  });
});
