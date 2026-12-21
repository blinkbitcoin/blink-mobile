import { type BtcMapPlace, useBtcMapPlaceNames, useBtcMapPlaces } from '@app/btcmap';
import MapComponent from '@app/components/map-component';
import MapStyles from '@app/components/map-component/map-styles.json';
import { usePlaceClusters } from '@app/components/map-component/use-place-clusters';
import { longitudeDeltaForZoom } from '@app/components/map-component/viewport';
import { updateMapLastCoords } from '@app/graphql/client-only-query';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { getUserRegion } from '@app/screens/map-screen/functions';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import type React from 'react';
import type { Region } from 'react-native-maps';
import { request } from 'react-native-permissions';

import { ContextForScreenWithTheme } from '../../../__tests__/screens/helper';

// The behaviours here all go through the native map's imperative handle, the
// permission prompt and the platform switch, which index.spec.tsx leaves real or
// unreachable. Everything below stands in for exactly those.

jest.mock('@app/btcmap/use-places', () => ({ useBtcMapPlaces: jest.fn() }));
jest.mock('@app/btcmap/use-place-names', () => ({ useBtcMapPlaceNames: jest.fn() }));

jest.mock('@app/screens/map-screen/functions', () => ({
  LOCATION_PERMISSION: 'LOCATION',
  getUserRegion: jest.fn(),
}));

jest.mock('react-native-permissions', () => ({
  request: jest.fn(),
  RESULTS: {
    GRANTED: 'granted',
    DENIED: 'denied',
    BLOCKED: 'blocked',
    UNAVAILABLE: 'unavailable',
    LIMITED: 'limited',
  },
}));

let mockIsIOS = true;
jest.mock('@rn-vui/base', () => ({
  ...jest.requireActual('@rn-vui/base'),
  get isIOS() {
    return mockIsIOS;
  },
}));

jest.mock('@app/graphql/client-only-query', () => ({
  ...jest.requireActual('@app/graphql/client-only-query'),
  updateMapLastCoords: jest.fn(),
}));

// Fired straight through, so a settled camera is saved without waiting out the
// debounce; what the debounce was asked for is checked separately.
const mockDebounceCancel = jest.fn();
const mockDebounce = jest.fn();
jest.mock('lodash.debounce', () => ({
  __esModule: true,
  default: (fn: (...args: unknown[]) => unknown, wait: number, options: unknown) => {
    mockDebounce(wait, options);
    return Object.assign((...args: unknown[]) => fn(...args), {
      cancel: mockDebounceCancel,
    });
  },
}));

// The real placement, wrapped so a test can count how often the map re-ran it.
const mockPlaceLabels = jest.fn();
jest.mock('@app/components/map-component/label-collision', () => {
  const actual = jest.requireActual('@app/components/map-component/label-collision');
  return {
    ...actual,
    placeLabels: (...args: unknown[]) => {
      mockPlaceLabels(...args);
      return actual.placeLabels(...args);
    },
  };
});

jest.mock('@app/components/map-component/use-place-clusters', () => ({
  usePlaceClusters: jest.fn(),
}));

const mockAnimateToRegion = jest.fn();
let mockMapHasHandle = true;
let capturedMapProps: Record<string, unknown> | undefined;
jest.mock('react-native-maps', () => {
  const ReactActual = jest.requireActual<typeof React>('react');
  const RN = jest.requireActual<typeof import('react-native')>('react-native');
  const MapView = ReactActual.forwardRef(
    (props: { children?: React.ReactNode }, ref: React.Ref<unknown>) => {
      ReactActual.useImperativeHandle(ref, () =>
        mockMapHasHandle ? { animateToRegion: mockAnimateToRegion } : null,
      );
      capturedMapProps = props as Record<string, unknown>;
      return ReactActual.createElement(RN.View, { testID: 'map-view' }, props.children);
    },
  );
  MapView.displayName = 'MockMapView';
  const Marker = ReactActual.forwardRef(
    (props: Record<string, unknown> & { children?: React.ReactNode }, _ref) =>
      ReactActual.createElement(
        RN.Pressable,
        { testID: props.testID as string, onPress: props.onPress as () => void },
        props.children as React.ReactNode,
      ),
  );
  return { __esModule: true, default: MapView, Marker };
});

// The settings prompt has its own spec; here it only has to show whether the
// map asked for it.
const mockToggleSettings = jest.fn();
let mockSettingsHasHandle = true;
jest.mock('@app/components/map-component/open-settings-modal', () => {
  const ReactActual = jest.requireActual<typeof React>('react');
  return {
    OpenSettingsModal: ReactActual.forwardRef((_props, ref) => {
      ReactActual.useImperativeHandle(ref, () =>
        mockSettingsHasHandle ? { toggleVisibility: mockToggleSettings } : null,
      );
      return null;
    }),
  };
});

let capturedSheetProps: Record<string, unknown> | undefined;
jest.mock('@app/components/map-component/place-sheet', () => ({
  PlaceSheet: (props: Record<string, unknown>) => {
    capturedSheetProps = props;
    return null;
  },
}));

let capturedSearchProps: Record<string, unknown> | undefined;
jest.mock('@app/components/map-component/place-search-modal', () => ({
  PlaceSearchModal: (props: Record<string, unknown>) => {
    capturedSearchProps = props;
    return null;
  },
}));

let capturedFilterProps: Record<string, unknown> | undefined;
jest.mock('@app/components/map-component/category-filter-sheet', () => ({
  CategoryFilterSheet: (props: Record<string, unknown>) => {
    capturedFilterProps = props;
    return null;
  },
}));

// Reads a callback the map handed one of its stand-ins, failing loudly when the
// stand-in has not rendered yet.
const handler = <T,>(props: Record<string, unknown> | undefined, name: string): T => {
  if (!props) throw new Error(`${name}: the component has not rendered`);
  return props[name] as T;
};

const mockedPlaces = useBtcMapPlaces as jest.MockedFunction<typeof useBtcMapPlaces>;
const mockedNames = useBtcMapPlaceNames as jest.MockedFunction<typeof useBtcMapPlaceNames>;
const mockedClusters = usePlaceClusters as jest.MockedFunction<typeof usePlaceClusters>;
const mockedGetUserRegion = getUserRegion as jest.MockedFunction<typeof getUserRegion>;
const mockedRequest = request as jest.MockedFunction<typeof request>;
const mockedSaveCoords = updateMapLastCoords as jest.MockedFunction<typeof updateMapLastCoords>;

const REGION: Region = {
  latitude: 51.5,
  longitude: -0.12,
  latitudeDelta: 0.02,
  longitudeDelta: 0.02,
};

const CLUSTER_TARGET: Region = {
  latitude: 51.6,
  longitude: -0.2,
  latitudeDelta: 0.005,
  longitudeDelta: 0.005,
};

const mockRegionForCluster = jest.fn((..._args: unknown[]) => CLUSTER_TARGET);

const place = (id: number): BtcMapPlace => ({
  id,
  latitude: 51.5 + id / 10000,
  longitude: -0.12,
  icon: 'local_cafe',
});

type MapProps = React.ComponentProps<typeof MapComponent>;

const renderMap = async (props: Partial<MapProps> = {}, mode: 'light' | 'dark' = 'light') => {
  const setPermissionsStatus = jest.fn();
  const alertOnLocationError = jest.fn();
  const screen = await render(
    <ContextForScreenWithTheme mode={mode}>
      <MapComponent
        userLocation={REGION}
        setPermissionsStatus={setPermissionsStatus}
        alertOnLocationError={alertOnLocationError}
        {...props}
      />
    </ContextForScreenWithTheme>,
  );
  return { ...screen, setPermissionsStatus, alertOnLocationError };
};

beforeEach(() => {
  jest.clearAllMocks();
  loadLocale('en');
  mockIsIOS = true;
  mockMapHasHandle = true;
  mockSettingsHasHandle = true;
  capturedMapProps = undefined;
  capturedSheetProps = undefined;
  capturedSearchProps = undefined;
  capturedFilterProps = undefined;
  mockedPlaces.mockReturnValue({
    places: [],
    isLoading: false,
    hasError: false,
    refresh: jest.fn(),
  });
  mockedNames.mockReturnValue(new Map());
  mockedClusters.mockReturnValue({
    places: [],
    clusters: [],
    regionForCluster: mockRegionForCluster,
  } as unknown as ReturnType<typeof usePlaceClusters>);
});

const pressLocation = async (screen: Awaited<ReturnType<typeof renderMap>>) => {
  await waitFor(() => expect(screen.getByTestId('location-button')).toBeTruthy());
  await act(async () => {
    await fireEvent.press(screen.getByTestId('location-button'));
  });
};

describe('MapComponent location', () => {
  it('flies to the user once they grant location', async () => {
    mockedRequest.mockResolvedValue('granted');
    mockedGetUserRegion.mockImplementation((callback) => callback(REGION));
    const screen = await renderMap();

    await pressLocation(screen);

    expect(mockedRequest).toHaveBeenCalledWith('LOCATION', expect.any(Function));
    await waitFor(() => expect(mockAnimateToRegion).toHaveBeenCalledWith(REGION));
    expect(screen.setPermissionsStatus).toHaveBeenCalledWith('granted');
    expect(screen.alertOnLocationError).not.toHaveBeenCalled();
  });

  it('goes straight to the user without asking when location is already granted', async () => {
    mockedGetUserRegion.mockImplementation((callback) => callback(REGION));
    const screen = await renderMap({ permissionsStatus: 'granted' });

    await pressLocation(screen);

    expect(mockedRequest).not.toHaveBeenCalled();
    expect(mockAnimateToRegion).toHaveBeenCalledWith(REGION);
    expect(capturedMapProps?.showsUserLocation).toBe(true);
  });

  it("does not draw the user's dot before location is granted", async () => {
    await renderMap({ permissionsStatus: 'denied' });

    await waitFor(() => expect(capturedMapProps?.showsUserLocation).toBe(false));
  });

  it('remembers the fix even when the map is not there to fly', async () => {
    mockMapHasHandle = false;
    mockedGetUserRegion.mockImplementation((callback) => callback(REGION));
    const screen = await renderMap({ permissionsStatus: 'granted' });

    await pressLocation(screen);

    expect(mockAnimateToRegion).not.toHaveBeenCalled();
    expect(screen.alertOnLocationError).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(capturedSheetProps?.userLocation).toEqual({
        latitude: REGION.latitude,
        longitude: REGION.longitude,
      }),
    );
  });

  it('alerts when the phone cannot say where it is', async () => {
    mockedGetUserRegion.mockImplementation((callback) => callback(undefined));
    const screen = await renderMap({ permissionsStatus: 'granted', userCoords: undefined });

    await pressLocation(screen);

    expect(screen.alertOnLocationError).toHaveBeenCalledTimes(1);
    expect(mockAnimateToRegion).not.toHaveBeenCalled();
    expect(capturedSheetProps?.userLocation).toBeUndefined();
  });

  it('alerts when the permission prompt itself fails', async () => {
    mockedRequest.mockRejectedValue(new Error('no prompt'));
    const screen = await renderMap();

    await pressLocation(screen);

    await waitFor(() => expect(screen.alertOnLocationError).toHaveBeenCalledTimes(1));
    expect(screen.setPermissionsStatus).not.toHaveBeenCalled();
  });

  it('records a refusal without flying or sending the user to settings', async () => {
    mockedRequest.mockResolvedValue('denied');
    const screen = await renderMap();

    await pressLocation(screen);

    await waitFor(() => expect(screen.setPermissionsStatus).toHaveBeenCalledWith('denied'));
    expect(mockedGetUserRegion).not.toHaveBeenCalled();
    expect(mockToggleSettings).not.toHaveBeenCalled();
  });

  it('leaves the location button off when location cannot be had at all', async () => {
    const unavailable = await renderMap({ permissionsStatus: 'unavailable' });
    await waitFor(() => expect(capturedMapProps).toBeDefined());
    expect(unavailable.queryByTestId('location-button')).toBeNull();
    await unavailable.unmount();

    const limited = await renderMap({ permissionsStatus: 'limited' });
    await waitFor(() => expect(capturedMapProps).toBeDefined());
    expect(limited.queryByTestId('location-button')).toBeNull();
  });
});

describe('MapComponent blocked location on iOS', () => {
  it('sends the user to settings once iOS has refused for good', async () => {
    mockedRequest.mockResolvedValue('blocked');
    const screen = await renderMap({ permissionsStatus: 'blocked' });

    // Already blocked, so the button asks again rather than centring.
    await pressLocation(screen);

    await waitFor(() => expect(mockToggleSettings).toHaveBeenCalledTimes(1));
    expect(screen.setPermissionsStatus).toHaveBeenCalledWith('blocked');
  });

  it('does not send the user to settings the first time iOS answers blocked', async () => {
    // iOS only ever prompts once; a first "blocked" is that prompt's answer.
    mockedRequest.mockResolvedValue('blocked');
    const screen = await renderMap({ permissionsStatus: 'denied' });

    await pressLocation(screen);

    await waitFor(() => expect(screen.setPermissionsStatus).toHaveBeenCalledWith('blocked'));
    expect(mockToggleSettings).not.toHaveBeenCalled();
  });

  it('survives the settings prompt not being mounted', async () => {
    mockSettingsHasHandle = false;
    mockedRequest.mockResolvedValue('blocked');
    const screen = await renderMap({ permissionsStatus: 'blocked' });

    await pressLocation(screen);

    await waitFor(() => expect(screen.setPermissionsStatus).toHaveBeenCalledWith('blocked'));
    expect(mockToggleSettings).not.toHaveBeenCalled();
  });
});

describe('MapComponent blocked location on Android', () => {
  beforeEach(() => {
    mockIsIOS = false;
  });

  it('sends the user to settings when Android blocks without showing a prompt', async () => {
    mockedRequest.mockResolvedValue('blocked');
    const screen = await renderMap();

    await pressLocation(screen);

    await waitFor(() => expect(mockToggleSettings).toHaveBeenCalledTimes(1));
    expect(screen.setPermissionsStatus).toHaveBeenCalledWith('blocked');
  });

  it("does not when the block is the answer to Android's second prompt", async () => {
    // The rationale callback only runs on the second request ever, so the user
    // has just said no to a real prompt and needs no settings detour on top.
    mockedRequest.mockImplementation(async (_permission, rationale) => {
      await (rationale as () => Promise<boolean>)();
      return 'blocked';
    });
    const screen = await renderMap();

    await pressLocation(screen);

    await waitFor(() => expect(screen.setPermissionsStatus).toHaveBeenCalledWith('blocked'));
    expect(mockToggleSettings).not.toHaveBeenCalled();
  });

  it('forgets the second-prompt flag once the answer is in', async () => {
    mockedRequest.mockImplementationOnce(async (_permission, rationale) => {
      await (rationale as () => Promise<boolean>)();
      return 'blocked';
    });
    mockedRequest.mockResolvedValueOnce('blocked');
    const screen = await renderMap();

    await pressLocation(screen);
    await waitFor(() => expect(screen.setPermissionsStatus).toHaveBeenCalledTimes(1));
    expect(mockToggleSettings).not.toHaveBeenCalled();

    await pressLocation(screen);

    await waitFor(() => expect(mockToggleSettings).toHaveBeenCalledTimes(1));
  });
});

describe('MapComponent camera', () => {
  it('follows the camera once it settles and saves where it came to rest', async () => {
    await renderMap();
    await waitFor(() => expect(capturedMapProps?.onRegionChangeComplete).toBeDefined());
    const next: Region = { ...REGION, latitude: 40.4, longitude: -3.7 };

    await act(() => {
      handler<(r: Region) => void>(capturedMapProps, 'onRegionChangeComplete')(next);
    });

    await waitFor(() =>
      expect(capturedSearchProps?.center).toEqual({ latitude: 40.4, longitude: -3.7 }),
    );
    expect(mockedSaveCoords).toHaveBeenCalledWith(expect.anything(), next);
    expect(mockDebounce).toHaveBeenCalledWith(1000, { trailing: true });
    expect(mockedClusters).toHaveBeenLastCalledWith([], next);
  });

  it('drops a pending save when the map goes away', async () => {
    const { unmount } = await renderMap();
    await waitFor(() => expect(capturedMapProps).toBeDefined());

    await unmount();

    expect(mockDebounceCancel).toHaveBeenCalled();
  });

  it("re-places names only when the map's size actually changes", async () => {
    const shop = place(1);
    mockedClusters.mockReturnValue({
      places: [shop],
      clusters: [],
      regionForCluster: mockRegionForCluster,
    } as unknown as ReturnType<typeof usePlaceClusters>);
    mockedNames.mockReturnValue(new Map([[shop.id, 'Engen']]));
    const { getByTestId, queryByTestId } = await renderMap();
    await waitFor(() => expect(capturedMapProps?.onLayout).toBeDefined());

    expect(queryByTestId('btcmap-label-1')).toBeNull();

    const layOut = async (width: number, height: number) =>
      act(() => {
        handler<(event: unknown) => void>(
          capturedMapProps,
          'onLayout',
        )({
          nativeEvent: { layout: { width, height, x: 0, y: 0 } },
        });
      });

    expect(mockPlaceLabels).not.toHaveBeenCalled();

    await layOut(384, 720);
    await waitFor(() => expect(getByTestId('btcmap-label-1')).toBeTruthy());
    const callsAfterFirstLayout = mockPlaceLabels.mock.calls.length;
    expect(callsAfterFirstLayout).toBeGreaterThan(0);
    expect(mockPlaceLabels).toHaveBeenLastCalledWith(
      [shop],
      new Map([[shop.id, 'Engen']]),
      expect.objectContaining({ viewport: { width: 384, height: 720 } }),
    );

    await layOut(384, 720);
    expect(mockPlaceLabels).toHaveBeenCalledTimes(callsAfterFirstLayout);
    expect(getByTestId('btcmap-label-1')).toBeTruthy();

    await layOut(400, 700);
    expect(mockPlaceLabels).toHaveBeenCalledTimes(callsAfterFirstLayout + 1);
    expect(mockPlaceLabels).toHaveBeenLastCalledWith(
      [shop],
      new Map([[shop.id, 'Engen']]),
      expect.objectContaining({ viewport: { width: 400, height: 700 } }),
    );
    expect(getByTestId('btcmap-label-1')).toBeTruthy();
  });

  it('draws the dark basemap in dark mode', async () => {
    await renderMap({}, 'dark');

    await waitFor(() => expect(capturedMapProps?.customMapStyle).toBe(MapStyles.dark));
  });

  it('draws the light basemap in light mode', async () => {
    await renderMap({}, 'light');

    await waitFor(() => expect(capturedMapProps?.customMapStyle).toBe(MapStyles.light));
  });
});

describe('MapComponent clusters', () => {
  const CLUSTER = { id: '7', latitude: 51.5, longitude: -0.12, count: 12 };

  beforeEach(() => {
    mockedClusters.mockReturnValue({
      places: [],
      clusters: [CLUSTER],
      regionForCluster: mockRegionForCluster,
    } as unknown as ReturnType<typeof usePlaceClusters>);
  });

  it('draws each cluster with its count', async () => {
    const { getByTestId, getByText } = await renderMap();

    await waitFor(() => expect(getByTestId('btcmap-cluster-7')).toBeTruthy());
    expect(getByText('12')).toBeTruthy();
  });

  it('flies into a cluster that is pressed, from wherever the camera last settled', async () => {
    const { getByTestId } = await renderMap();
    await waitFor(() => expect(getByTestId('btcmap-cluster-7')).toBeTruthy());
    const settled: Region = { ...REGION, latitude: 51.51 };
    await act(() => {
      handler<(r: Region) => void>(capturedMapProps, 'onRegionChangeComplete')(settled);
    });

    await fireEvent.press(getByTestId('btcmap-cluster-7'));

    expect(mockRegionForCluster).toHaveBeenCalledWith(CLUSTER, settled);
    expect(mockAnimateToRegion).toHaveBeenCalledWith(CLUSTER_TARGET, 350);
  });

  it('does nothing on a cluster press while the map has no handle', async () => {
    mockMapHasHandle = false;
    const { getByTestId } = await renderMap();
    await waitFor(() => expect(getByTestId('btcmap-cluster-7')).toBeTruthy());

    await fireEvent.press(getByTestId('btcmap-cluster-7'));

    expect(mockAnimateToRegion).not.toHaveBeenCalled();
  });
});

describe('MapComponent search result', () => {
  const picked = { ...place(7), latitude: 48.85, longitude: 2.35 };

  const pick = async () => {
    await waitFor(() => expect(capturedSearchProps).toBeDefined());
    await act(() => {
      handler<(p: BtcMapPlace) => void>(capturedSearchProps, 'onSelect')(picked);
    });
  };

  it("flies to the result at street zoom, keeping the map's aspect", async () => {
    await renderMap();

    await pick();

    const longitudeDelta = longitudeDeltaForZoom(17);
    expect(mockAnimateToRegion).toHaveBeenCalledWith(
      {
        latitude: 48.85,
        longitude: 2.35,
        longitudeDelta,
        latitudeDelta: longitudeDelta * (REGION.latitudeDelta / REGION.longitudeDelta),
      },
      350,
    );
  });

  it('opens the sheet on the result straight away on Android', async () => {
    mockIsIOS = false;
    await renderMap();

    await pick();

    await waitFor(() => expect((capturedSheetProps?.place as BtcMapPlace)?.id).toBe(7));
    expect(capturedSearchProps?.isVisible).toBe(false);
  });

  it('closes the sheet it opened', async () => {
    mockIsIOS = false;
    await renderMap();
    await pick();
    await waitFor(() => expect((capturedSheetProps?.place as BtcMapPlace)?.id).toBe(7));

    await act(() => {
      handler<() => void>(capturedSheetProps, 'onClose')();
    });

    await waitFor(() => expect(capturedSheetProps?.place).toBeNull());
  });
});

describe('MapComponent filter sheet', () => {
  it('closes when it asks to', async () => {
    const { getByTestId } = await renderMap();
    await waitFor(() => expect(capturedFilterProps).toBeDefined());
    await fireEvent.press(getByTestId('open-category-filter'));
    await waitFor(() => expect(capturedFilterProps?.isVisible).toBe(true));

    await act(() => {
      handler<() => void>(capturedFilterProps, 'onClose')();
    });

    await waitFor(() => expect(capturedFilterProps?.isVisible).toBe(false));
  });
});
