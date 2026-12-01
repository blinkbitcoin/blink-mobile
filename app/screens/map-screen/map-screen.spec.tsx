import { getUserRegion } from '@app/screens/map-screen/functions';
import { MapScreen } from '@app/screens/map-screen/map-screen';
import { act, render, waitFor } from '@testing-library/react-native';
import type React from 'react';
import { Alert } from 'react-native';
import { check, type PermissionStatus, RESULTS } from 'react-native-permissions';

let capturedMapProps: Record<string, unknown> | undefined;
let capturedScreenProps: Record<string, unknown> | undefined;

const STORED_REGION = {
  latitude: 13.5,
  longitude: -89.4,
  latitudeDelta: 0.05,
  longitudeDelta: 0.05,
};
/** Region null is the first-ever visit: the screen falls back to the detected country. */
let mockLastRegion: { region: typeof STORED_REGION | null } | undefined = {
  region: STORED_REGION,
};

/** Mirrors the screen's own default, which it does not export. */
const EL_ZONTE_COORDS = {
  latitude: 13.496743,
  longitude: -89.439462,
  latitudeDelta: 0.02,
  longitudeDelta: 0.02,
};

let mockCountryCode: string | undefined = 'SV';
jest.mock('@app/hooks/use-device-location', () => ({
  __esModule: true,
  default: () => ({ countryCode: mockCountryCode, loading: false }),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      common: { error: () => 'Error' },
      MapScreen: { error: () => 'Map error', title: () => 'Map' },
    },
  }),
}));

let mockLastRegionError: Error | undefined;
jest.mock('@app/graphql/generated', () => ({
  useRegionQuery: () => ({
    data: mockLastRegion,
    error: mockLastRegionError,
  }),
}));

jest.mock('@react-native-community/geolocation', () => ({
  setRNConfiguration: jest.fn(),
}));

jest.mock('react-native-permissions', () => ({
  check: jest.fn().mockResolvedValue('denied'),
  request: jest.fn(),
  PermissionStatus: {} as PermissionStatus,
  RESULTS: {
    GRANTED: 'granted',
    DENIED: 'denied',
    BLOCKED: 'blocked',
    UNAVAILABLE: 'unavailable',
    LIMITED: 'limited',
  } as typeof RESULTS,
}));

jest.mock('@app/screens/map-screen/functions', () => ({
  LOCATION_PERMISSION: 'LOCATION',
  getUserRegion: jest.fn(),
}));

jest.mock('@app/components/screen', () => {
  const ReactActual = jest.requireActual('react');
  const RN = jest.requireActual('react-native');
  return {
    Screen: ({ children, ...props }: { children?: React.ReactNode }) => {
      capturedScreenProps = props;
      return ReactActual.createElement(RN.View, null, children);
    },
  };
});

jest.mock('@app/components/map-component', () => {
  const ReactActual = jest.requireActual('react');
  const RN = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: (props: Record<string, unknown>) => {
      capturedMapProps = props;
      return ReactActual.createElement(RN.View, { testID: 'map-component' });
    },
  };
});

const mockedCheck = check as jest.MockedFunction<typeof check>;
const mockedGetUserRegion = getUserRegion as jest.MockedFunction<typeof getUserRegion>;

const waitForMap = async () =>
  waitFor(() => {
    if (!capturedMapProps) throw new Error('MapComponent not yet mounted');
  });

describe('MapScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    capturedMapProps = undefined;
    capturedScreenProps = undefined;
    mockedCheck.mockResolvedValue(RESULTS.DENIED);
    mockCountryCode = 'SV';
    mockLastRegion = { region: STORED_REGION };
    mockLastRegionError = undefined;
  });

  it('excludes the bottom safe-area edge the tab bar already reserves', async () => {
    await render(<MapScreen />);
    await waitForMap();

    expect(capturedScreenProps?.edges).toEqual(['left', 'right']);
  });

  it('falls back to the last viewed region when location is denied', async () => {
    await render(<MapScreen />);
    await waitForMap();

    expect(capturedMapProps?.userLocation).toEqual({
      latitude: 13.5,
      longitude: -89.4,
      latitudeDelta: 0.05,
      longitudeDelta: 0.05,
    });
  });

  it("withholds the user's coordinates when location was never granted", async () => {
    // The place sheet only trusts the device clock for nearby places, so an
    // absent fix has to stay absent rather than default to the map centre.
    await render(<MapScreen />);
    await waitForMap();

    expect(capturedMapProps?.userCoords).toBeUndefined();
    expect(capturedMapProps?.permissionsStatus).toBe(RESULTS.DENIED);
  });

  it('passes the real fix through once location is granted', async () => {
    mockedCheck.mockResolvedValue(RESULTS.GRANTED);
    mockedGetUserRegion.mockImplementation((callback) =>
      callback({
        latitude: 51.5,
        longitude: -0.12,
        latitudeDelta: 0.02,
        longitudeDelta: 0.02,
      }),
    );

    await render(<MapScreen />);
    await waitForMap();

    expect(capturedMapProps?.userCoords).toEqual({ latitude: 51.5, longitude: -0.12 });
  });

  describe('initial region', () => {
    const renderMap = async () => {
      await render(<MapScreen />);
      await waitForMap();
    };

    it('reuses the stored region from a previous visit', async () => {
      await renderMap();

      expect(capturedMapProps?.userLocation).toEqual(STORED_REGION);
    });

    it('centres on the detected country on a first visit', async () => {
      mockLastRegion = { region: null };

      await renderMap();

      expect(capturedMapProps?.userLocation).toEqual(
        expect.objectContaining({ latitude: expect.any(Number) }),
      );
      expect(capturedMapProps?.userLocation).not.toEqual(STORED_REGION);
    });

    /** Anon resolves no country at all, and the last-region path no longer waits for one. */
    it('falls back to the default coords without a resolved country', async () => {
      mockLastRegion = { region: null };
      mockCountryCode = undefined;

      await renderMap();

      expect(capturedMapProps?.userLocation).toEqual(EL_ZONTE_COORDS);
    });

    it('falls back to the default coords for an unrecognised country', async () => {
      mockLastRegion = { region: null };
      mockCountryCode = 'ZZ';

      await renderMap();

      expect(capturedMapProps?.userLocation).toEqual(EL_ZONTE_COORDS);
    });
  });

  it('falls back to the last viewed region when a granted fix cannot be read', async () => {
    mockedCheck.mockResolvedValue(RESULTS.GRANTED);
    mockedGetUserRegion.mockImplementation((callback) => callback(undefined));

    await render(<MapScreen />);
    await waitForMap();

    expect(mockedGetUserRegion).toHaveBeenCalledTimes(1);
    expect(capturedMapProps?.userLocation).toEqual(STORED_REGION);
    expect(capturedMapProps?.userCoords).toBeUndefined();
    expect(capturedMapProps?.permissionsStatus).toBe(RESULTS.GRANTED);
  });

  it('does not look up the device position while permission is not granted', async () => {
    await render(<MapScreen />);
    await waitForMap();

    expect(mockedCheck).toHaveBeenCalledWith('LOCATION');
    expect(mockedGetUserRegion).not.toHaveBeenCalled();
  });

  it('centres on El Zonte and alerts when the last region cannot be loaded', async () => {
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    mockLastRegion = undefined;
    mockLastRegionError = new Error('network down');
    // Keep the permission check pending so only the error path decides the region.
    mockedCheck.mockReturnValue(
      new Promise(() => {
        // never settles
      }),
    );

    await render(<MapScreen />);
    await waitForMap();

    expect(capturedMapProps?.userLocation).toEqual(EL_ZONTE_COORDS);
    expect(alertSpy).toHaveBeenCalledWith('Error', 'Map error');
    alertSpy.mockRestore();
  });

  it('hands the map an alert for location errors', async () => {
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await render(<MapScreen />);
    await waitForMap();

    await act(() => {
      (capturedMapProps?.alertOnLocationError as (() => void) | undefined)?.();
    });

    expect(alertSpy).toHaveBeenCalledWith('Error', 'Map error');
    alertSpy.mockRestore();
  });

  it('lets the map update the permission status it was handed', async () => {
    await render(<MapScreen />);
    await waitForMap();

    await act(() => {
      (capturedMapProps?.setPermissionsStatus as ((s: PermissionStatus) => void) | undefined)?.(
        RESULTS.GRANTED,
      );
    });

    expect(capturedMapProps?.permissionsStatus).toBe(RESULTS.GRANTED);
  });
});
