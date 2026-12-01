const mockGetCurrentPosition = jest.fn();
jest.mock('@react-native-community/geolocation', () => ({
  __esModule: true,
  default: {
    getCurrentPosition: (...args: unknown[]) => mockGetCurrentPosition(...args),
  },
}));

jest.mock('react-native-permissions', () => ({
  PERMISSIONS: {
    IOS: { LOCATION_WHEN_IN_USE: 'ios.permission.LOCATION_WHEN_IN_USE' },
    ANDROID: { ACCESS_FINE_LOCATION: 'android.permission.ACCESS_FINE_LOCATION' },
  },
}));

let mockIsIos = false;
jest.mock('@app/utils/helper', () => ({
  get isIos() {
    return mockIsIos;
  },
}));

const loadFunctions = (): typeof import('@app/screens/map-screen/functions') => {
  let mod: typeof import('@app/screens/map-screen/functions') | undefined;
  jest.isolateModules(() => {
    mod = jest.requireActual('@app/screens/map-screen/functions');
  });
  return mod as typeof import('@app/screens/map-screen/functions');
};

describe('map screen functions', () => {
  beforeEach(() => {
    mockGetCurrentPosition.mockReset();
    mockIsIos = false;
  });

  describe('LOCATION_PERMISSION', () => {
    it('asks for fine location on Android', () => {
      mockIsIos = false;

      expect(loadFunctions().LOCATION_PERMISSION).toBe('android.permission.ACCESS_FINE_LOCATION');
    });

    it('asks for when-in-use location on iOS', () => {
      mockIsIos = true;

      expect(loadFunctions().LOCATION_PERMISSION).toBe('ios.permission.LOCATION_WHEN_IN_USE');
    });
  });

  describe('getUserRegion', () => {
    it('reports a tight region around the device position', () => {
      const { getUserRegion } = loadFunctions();
      const callback = jest.fn();

      getUserRegion(callback);
      const [onSuccess, , options] = mockGetCurrentPosition.mock.calls[0];
      onSuccess({ coords: { latitude: 51.5, longitude: -0.12 }, timestamp: 0 });

      expect(options).toEqual({ timeout: 5000 });
      expect(callback).toHaveBeenCalledWith({
        latitude: 51.5,
        longitude: -0.12,
        latitudeDelta: 0.02,
        longitudeDelta: 0.02,
      });
    });

    it('stays silent when the position callback delivers no data', () => {
      const { getUserRegion } = loadFunctions();
      const callback = jest.fn();

      getUserRegion(callback);
      mockGetCurrentPosition.mock.calls[0][0](undefined);

      expect(callback).not.toHaveBeenCalled();
    });

    it('reports no region when the position lookup fails', () => {
      const { getUserRegion } = loadFunctions();
      const callback = jest.fn();

      getUserRegion(callback);
      mockGetCurrentPosition.mock.calls[0][1]({ code: 3, message: 'timeout' });

      expect(callback).toHaveBeenCalledTimes(1);
      expect(callback).toHaveBeenCalledWith(undefined);
    });

    it('reports no region when the geolocation module throws', () => {
      mockGetCurrentPosition.mockImplementation(() => {
        throw new Error('native module missing');
      });
      const { getUserRegion } = loadFunctions();
      const callback = jest.fn();

      getUserRegion(callback);

      expect(callback).toHaveBeenCalledWith(undefined);
    });
  });
});
