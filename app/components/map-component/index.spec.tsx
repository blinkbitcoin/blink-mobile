import { type BtcMapPlace, useBtcMapPlaceNames, useBtcMapPlaces } from '@app/btcmap';
import MapComponent from '@app/components/map-component';
import MapStyles from '@app/components/map-component/map-styles.json';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { BAR_HEIGHT } from '@app/navigation/bottom-tab-bar-style';
import { getUserRegion } from '@app/screens/map-screen/functions';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import type React from 'react';
import { StyleSheet } from 'react-native';
import type { Region } from 'react-native-maps';
import { generateSecureRandom } from 'react-native-securerandom';
import { v4 as uuidv4 } from 'uuid';

import { ContextForScreen } from '../../../__tests__/screens/helper';

const mockRefresh = jest.fn();

// The map screen is a tab screen, and the add-place panel takes the tab bar
// away while it is open. Only the navigation object can say whether it did, so
// its `setOptions` is the one thing swapped out here.
const mockSetOptions = jest.fn();
jest.mock('@react-navigation/native', () => {
  const actual = jest.requireActual<typeof import('@react-navigation/native')>(
    '@react-navigation/native',
  );
  return {
    __esModule: true,
    ...actual,
    useNavigation: () => ({ ...actual.useNavigation(), setOptions: mockSetOptions }),
  };
});

jest.mock('@app/btcmap/use-places', () => ({ useBtcMapPlaces: jest.fn() }));

jest.mock('@app/btcmap/use-place-names', () => ({ useBtcMapPlaceNames: jest.fn() }));

jest.mock('@app/screens/map-screen/functions', () => ({
  LOCATION_PERMISSION: 'LOCATION',
  getUserRegion: jest.fn(),
}));

let mockTopInset = 0;
let mockBottomInset = 0;
let mockLeftInset = 0;
jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual('react-native-safe-area-context'),
  useSafeAreaInsets: () => ({
    top: mockTopInset,
    bottom: mockBottomInset,
    left: mockLeftInset,
    right: 0,
  }),
}));

jest.mock('react-native-permissions', () => ({
  request: jest.fn().mockResolvedValue('granted'),
  RESULTS: {
    GRANTED: 'granted',
    DENIED: 'denied',
    BLOCKED: 'blocked',
    UNAVAILABLE: 'unavailable',
    LIMITED: 'limited',
  },
}));

let capturedMapProps: Record<string, unknown> | undefined;
// The map only ever moves through this handle, so it is also the only way to
// see whether a tap moved it.
const mockAnimateToRegion = jest.fn();
jest.mock('react-native-maps', () => {
  const ReactActual = jest.requireActual<typeof React>('react');
  const RN = jest.requireActual<typeof import('react-native')>('react-native');
  const MapView = ReactActual.forwardRef(
    (props: { children?: React.ReactNode }, ref: React.Ref<unknown>) => {
      capturedMapProps = props as Record<string, unknown>;
      ReactActual.useImperativeHandle(ref, () => ({
        animateToRegion: mockAnimateToRegion,
      }));
      return ReactActual.createElement(RN.View, { testID: 'map-view' }, props.children);
    },
  );
  MapView.displayName = 'MockMapView';
  return {
    __esModule: true,
    default: MapView,
    Marker: (props: Record<string, unknown> & { children?: React.ReactNode }) =>
      ReactActual.createElement(
        RN.View,
        { testID: props.testID as string },
        props.children as React.ReactNode,
      ),
  };
});

// The sheet has its own spec; here it only needs to report what it was handed.
let capturedSheetProps: Record<string, unknown> | undefined;
jest.mock('@app/components/map-component/place-sheet', () => ({
  PlaceSheet: (props: Record<string, unknown>) => {
    capturedSheetProps = props;
    return null;
  },
}));

// Same for the search and the filter: each has its own spec, so here they are
// only a way to see what the map asks them for and to answer back.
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

// The form has its own spec too, so this stands in for it — the map's side of
// adding a place is the pin, the form's mounting, and what passes between them.
//
// Whether it is on screen is its being mounted at all now, rather than a prop:
// the map unmounts it to end an attempt. It counts its mountings for the same
// reason — the form holds what has been typed, so the map throwing a
// half-filled one away is a mount and keeping it through a pan is the absence
// of one.
let capturedAddPlaceProps: Record<string, unknown> | undefined;
let addPlaceMountCount = 0;
let isAddPlaceMounted = false;
jest.mock('@app/components/map-component/add-place-panel', () => {
  const ReactActual = jest.requireActual<typeof React>('react');
  return {
    AddPlacePanel: (props: Record<string, unknown>) => {
      capturedAddPlaceProps = props;
      ReactActual.useEffect(() => {
        addPlaceMountCount += 1;
        isAddPlaceMounted = true;
        return () => {
          isAddPlaceMounted = false;
        };
      }, []);
      return null;
    },
  };
});

// Which account is signed in is the whole gate on adding a place, so both
// halves of it are driven from here.
let mockIsAuthed = true;
jest.mock('@app/graphql/is-authed-context', () => ({
  ...jest.requireActual('@app/graphql/is-authed-context'),
  useIsAuthed: () => mockIsAuthed,
}));

// Only the hook is swapped, not the module: `ContextForScreen` mounts the
// provider that lives in it, and the rest of the tree reads the real registry
// through the same hook.
let mockIsSelfCustodialAccount = false;
jest.mock('@app/hooks/use-account-registry', () => {
  const actual = jest.requireActual<typeof import('@app/hooks/use-account-registry')>(
    '@app/hooks/use-account-registry',
  );
  const { AccountType } =
    jest.requireActual<typeof import('@app/types/wallet')>('@app/types/wallet');
  return {
    ...actual,
    useAccountRegistry: () => ({
      ...actual.useAccountRegistry(),
      activeAccount: {
        type: mockIsSelfCustodialAccount ? AccountType.SelfCustodial : AccountType.Custodial,
      },
    }),
  };
});

// The backend refuses place submissions below account level two, so the
// button's third gate is driven from here too. The rest of the module is the
// real thing — mocking it wholesale would leave AccountLevel and
// LevelContextProvider undefined for everything else in the render tree.
let mockIsAtLeastLevelTwo = true;
jest.mock('@app/graphql/level-context', () => ({
  ...jest.requireActual('@app/graphql/level-context'),
  useLevel: () => ({
    isAtLeastLevelZero: true,
    isAtLeastLevelOne: true,
    isAtLeastLevelTwo: mockIsAtLeastLevelTwo,
    isAtLeastLevelThree: false,
    currentLevel: 'TWO',
  }),
}));

// The kill switch's other half: off means no pins and no way to add one.
let mockBtcMapPlacesEnabled = true;
jest.mock('@app/config/feature-flags-context', () => ({
  ...jest.requireActual('@app/config/feature-flags-context'),
  useRemoteConfig: () => ({ btcMapPlacesEnabled: mockBtcMapPlacesEnabled }),
}));

// A dev build opens the add-place button whatever the gates say, and Jest's
// React Native preset runs with `__DEV__` true — so every gate below is only
// observable with it pinned to false. Restored after the file so nothing that
// runs later inherits the release value.
const realIsDevBuild = __DEV__;
const setDevBuild = (value: boolean) => {
  (global as unknown as { __DEV__: boolean }).__DEV__ = value;
};
afterAll(() => setDevBuild(realIsDevBuild));

const mockToastShow = jest.fn();
jest.mock('@app/utils/toast', () => ({
  toastShow: (args: unknown) => mockToastShow(args),
}));

// Failures are reported rather than swallowed — see use-place-submission.ts and
// the submission-id minting in index.tsx. Held onto so a test can see them.
const mockReportError = jest.fn();
jest.mock('@app/utils/error-logging', () => ({
  reportError: (...args: unknown[]) => mockReportError(...args),
}));

// The hook talks to the backend; here the map only needs to be told whether
// the place went.
const mockSubmitPlace = jest.fn();
jest.mock('@app/btcmap/use-place-submission', () => ({
  useSubmitBtcMapPlace: () => ({ submitPlace: mockSubmitPlace }),
}));

// Stands in for the navigator's own bar style. The real hook reads theme
// colours, which cannot be flipped from a test; this can, which is how a
// switch to dark while the map screen stays mounted is played out here.
let mockTabBarStyle: unknown = { backgroundColor: 'light' };
const mockUseBottomTabBarStyle = jest.fn((_options?: { overContent?: boolean }) => mockTabBarStyle);
jest.mock('@app/navigation/bottom-tab-bar-style', () => ({
  BAR_HEIGHT: jest.requireActual('@app/navigation/bottom-tab-bar-style').BAR_HEIGHT,
  useBottomTabBarStyle: (options?: { overContent?: boolean }) => mockUseBottomTabBarStyle(options),
}));

const mockedPlaces = useBtcMapPlaces as jest.MockedFunction<typeof useBtcMapPlaces>;
const mockedNames = useBtcMapPlaceNames as jest.MockedFunction<typeof useBtcMapPlaceNames>;
const mockedGetUserRegion = getUserRegion as jest.MockedFunction<typeof getUserRegion>;
// Root-level module mock, so it is already a jest.fn — see
// __mocks__/react-native-securerandom.js. Held onto here so a test can keep an
// id half-minted.
const mockedSecureRandom = generateSecureRandom as jest.MockedFunction<typeof generateSecureRandom>;

const REGION: Region = {
  latitude: 51.5,
  longitude: -0.12,
  latitudeDelta: 0.02,
  longitudeDelta: 0.02,
};

const place = (id: number, icon = 'local_cafe'): BtcMapPlace => ({
  id,
  latitude: 51.5 + id / 10000,
  longitude: -0.12,
  icon,
});

const setPlaces = (overrides: Partial<ReturnType<typeof useBtcMapPlaces>> = {}) =>
  mockedPlaces.mockReturnValue({
    places: [],
    isLoading: false,
    hasError: false,
    refresh: mockRefresh,
    ...overrides,
  });

const renderMap = async (props: Partial<React.ComponentProps<typeof MapComponent>> = {}) =>
  render(
    <ContextForScreen>
      <MapComponent
        userLocation={REGION}
        setPermissionsStatus={jest.fn()}
        alertOnLocationError={jest.fn()}
        {...props}
      />
    </ContextForScreen>,
  );

const Tab = createBottomTabNavigator();

/** The map as the app mounts it: a tab whose bar is sized and laid over it the way
 *  root-navigator.tsx does. */
const renderMapInTabs = () =>
  render(
    <ContextForScreen>
      <Tab.Navigator
        screenOptions={{
          headerShown: false,
          tabBarStyle: {
            height: BAR_HEIGHT + mockBottomInset,
            paddingBottom: mockBottomInset,
            position: 'absolute',
          },
        }}
      >
        <Tab.Screen name="Map">
          {() => (
            <MapComponent
              userLocation={REGION}
              setPermissionsStatus={jest.fn()}
              alertOnLocationError={jest.fn()}
            />
          )}
        </Tab.Screen>
      </Tab.Navigator>
    </ContextForScreen>,
  );

beforeEach(() => {
  jest.clearAllMocks();
  mockTabBarStyle = { backgroundColor: 'light' };
  loadLocale('en');
  capturedSheetProps = undefined;
  capturedSearchProps = undefined;
  capturedFilterProps = undefined;
  capturedAddPlaceProps = undefined;
  addPlaceMountCount = 0;
  isAddPlaceMounted = false;
  capturedMapProps = undefined;
  mockIsAuthed = true;
  mockIsSelfCustodialAccount = false;
  mockIsAtLeastLevelTwo = true;
  mockBtcMapPlacesEnabled = true;
  mockTopInset = 0;
  mockBottomInset = 0;
  mockLeftInset = 0;
  setDevBuild(false);
  mockSubmitPlace.mockResolvedValue({ submitted: true });
  setPlaces();
  mockedNames.mockReturnValue(new Map());
});

type SendPlace = (submission: unknown) => Promise<string | null>;

const SUBMISSION = {
  name: 'Hope House',
  category: 'cafes',
  latitude: REGION.latitude,
  longitude: REGION.longitude,
};

// The form is stubbed out here, so this is what tapping its submit button
// amounts to — including what the map answers back for the form to show.
const sendFromForm = async (): Promise<{ reason?: string | null }> => {
  const sent: { reason?: string | null } = {};
  await act(async () => {
    sent.reason = await handler<SendPlace>(capturedAddPlaceProps, 'onSubmit')(SUBMISSION);
  });
  return sent;
};

// The map is measured before anything can be placed in it, and the placement
// works in the view's own pixels — so a test that wants labels has to lay it out.
const layOutMap = async (width = 384, height = 720) => {
  await waitFor(() => expect(capturedMapProps?.onLayout).toBeDefined());
  await act(async () => {
    handler<(event: unknown) => void>(
      capturedMapProps,
      'onLayout',
    )({
      nativeEvent: { layout: { width, height, x: 0, y: 0 } },
    });
  });
};

describe('MapComponent', () => {
  it('says it is loading only while there is nothing to show', async () => {
    setPlaces({ isLoading: true });
    const loading = await renderMap();
    await waitFor(() => expect(loading.getByText('Loading places from BTC Map')).toBeTruthy());

    // A background refresh over an already-drawn map is not worth a banner.
    setPlaces({ isLoading: true, places: [place(1)] });
    const refreshing = await renderMap();
    expect(refreshing.queryByText('Loading places from BTC Map')).toBeNull();
  });

  it('offers a retry when the places could not be loaded', async () => {
    setPlaces({ hasError: true });
    const { getByText } = await renderMap();

    await waitFor(() => expect(getByText("Couldn't load places from BTC Map")).toBeTruthy());
    await fireEvent.press(getByText('Try Again'));

    expect(mockRefresh).toHaveBeenCalled();
  });

  it('keeps the licence credit off the map, where a large font swallowed it', async () => {
    // It is a chip at a fixed 11pt no longer: at the system's largest font size
    // it grew over the streets it was crediting. The credit now reads as a
    // footnote at the foot of the place sheet, where it has room to grow — see
    // place-sheet.spec.tsx.
    const { queryByText } = await renderMap();

    await waitFor(() => expect(queryByText(/OpenStreetMap/)).toBeNull());
  });

  it("keeps the search bar, the locate and add-place buttons 20 in from the map's edges", async () => {
    const { getByTestId } = await renderMap();

    await waitFor(() => expect(getByTestId('location-button-anchor')).toBeTruthy());
    expect(StyleSheet.flatten(getByTestId('map-search-bar').props.style)).toMatchObject({
      top: 20,
      left: 20,
      right: 20,
    });
    expect(StyleSheet.flatten(getByTestId('location-button-anchor').props.style)).toMatchObject({
      bottom: 20,
      right: 20,
    });
    expect(StyleSheet.flatten(getByTestId('open-add-place').props.style)).toMatchObject({
      bottom: 20,
      left: 20,
    });
  });

  it('names the locate button for a screen reader, which would otherwise read only an icon', async () => {
    const { getByTestId } = await renderMap();

    await waitFor(() => expect(getByTestId('location-button')).toBeTruthy());
    expect(getByTestId('location-button').props).toMatchObject({
      accessibilityRole: 'button',
      accessibilityLabel: 'Show my location',
    });
  });

  it('keeps the 20 past the top system bar, and adds no side inset Screen already took', async () => {
    mockTopInset = 47;
    mockLeftInset = 44;
    const { getByTestId } = await renderMap();

    await waitFor(() => expect(getByTestId('location-button-anchor')).toBeTruthy());
    expect(StyleSheet.flatten(getByTestId('map-search-bar').props.style)).toMatchObject({
      top: 67,
      left: 20,
      right: 20,
    });
    expect(StyleSheet.flatten(getByTestId('location-button-anchor').props.style)).toMatchObject({
      right: 20,
    });
    expect(StyleSheet.flatten(getByTestId('open-add-place').props.style)).toMatchObject({
      left: 20,
    });
  });

  it('keeps the bottom controls and the attribution 20 above the tab bar the map runs under', async () => {
    // Rendered in a real tab navigator, so the offset comes from the bar it
    // actually sits on rather than from what the test assumes about it. The
    // bar is 73 + 34 here, and it already took the system bar.
    mockBottomInset = 34;
    const { getByTestId } = await renderMapInTabs();

    await waitFor(() => expect(getByTestId('location-button-anchor')).toBeTruthy());
    expect(StyleSheet.flatten(getByTestId('location-button-anchor').props.style)).toMatchObject({
      bottom: 127,
    });
    expect(StyleSheet.flatten(getByTestId('open-add-place').props.style)).toMatchObject({
      bottom: 127,
    });
    expect(capturedMapProps?.mapPadding).toEqual({
      top: 0,
      right: 0,
      bottom: 107,
      left: 0,
    });
  });

  it("gives the map back the bar's space while a place is being added", async () => {
    // The bar is hidden and the form sits below the map, so nothing covers the
    // map's bottom edge any more.
    mockBottomInset = 34;
    const { getByTestId } = await renderMapInTabs();

    await waitFor(() => expect(getByTestId('open-add-place')).toBeTruthy());
    await fireEvent.press(getByTestId('open-add-place'));

    await waitFor(() =>
      expect(StyleSheet.flatten(getByTestId('location-button-anchor').props.style)).toMatchObject({
        bottom: 20,
      }),
    );
    expect(capturedMapProps?.mapPadding).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
  });

  it('keeps the bottom controls 20 past the system bar where no tab bar is under the map', async () => {
    // No route renders the map without its tab bar today (MapScreen is only
    // mounted as a tab), so 54 is not the shipped layout. This pins the
    // fallback for the day the map is shown full screen.
    mockBottomInset = 34;
    const { getByTestId } = await renderMap();

    await waitFor(() => expect(getByTestId('location-button-anchor')).toBeTruthy());
    expect(StyleSheet.flatten(getByTestId('location-button-anchor').props.style)).toMatchObject({
      bottom: 54,
    });
    expect(StyleSheet.flatten(getByTestId('open-add-place').props.style)).toMatchObject({
      bottom: 54,
    });
    expect(capturedMapProps?.mapPadding).toEqual({
      top: 0,
      right: 0,
      bottom: 34,
      left: 0,
    });
  });

  it('does not lift the locate button past 20 while the add-place form owns the bottom', async () => {
    mockBottomInset = 34;
    const { getByTestId } = await renderMap();

    await waitFor(() => expect(getByTestId('open-add-place')).toBeTruthy());
    await fireEvent.press(getByTestId('open-add-place'));

    await waitFor(() =>
      expect(StyleSheet.flatten(getByTestId('location-button-anchor').props.style)).toMatchObject({
        bottom: 20,
      }),
    );
  });

  it('draws a pin for each place the clusterer resolves', async () => {
    setPlaces({ places: [place(1), place(2)] });
    const { getByTestId } = await renderMap();

    await waitFor(() => expect(getByTestId('btcmap-place-1')).toBeTruthy());
    expect(getByTestId('btcmap-place-2')).toBeTruthy();
  });

  it('labels a place whose name has arrived, beside its pin', async () => {
    const shop = place(1);
    setPlaces({ places: [shop] });
    mockedNames.mockReturnValue(new Map([[shop.id, 'Pupusería Victoria']]));

    const { getByTestId } = await renderMap();
    await layOutMap();

    expect(getByTestId('btcmap-label-1')).toBeTruthy();
  });

  it('drops the names that would land on each other, keeping the pins', async () => {
    // Two merchants eleven metres apart — the density of Berlín, SV, where every
    // name overlapped its neighbours into noise. Both pins must still draw: it
    // is the name that loses a collision, never the merchant.
    const near = { latitude: 51.5, longitude: -0.12, icon: 'local_cafe' };
    const places = [
      { ...near, id: 1 },
      { ...near, id: 2, latitude: 51.5001 },
    ];
    setPlaces({ places });
    mockedNames.mockReturnValue(
      new Map([
        [1, 'Pupusería Victoria'],
        [2, 'Tienda Maxim'],
      ]),
    );

    const { getByTestId, queryByTestId } = await renderMap();
    await layOutMap();

    expect(getByTestId('btcmap-place-1')).toBeTruthy();
    expect(getByTestId('btcmap-place-2')).toBeTruthy();

    const labelled = [1, 2].filter((id) => queryByTestId(`btcmap-label-${id}`));
    expect(labelled).toHaveLength(1);
  });

  it('labels both when there is room for both', async () => {
    // The same two names, a third of the viewport apart rather than a hair.
    const places = [
      { id: 1, latitude: 51.5, longitude: -0.12, icon: 'local_cafe' },
      { id: 2, latitude: 51.4945, longitude: -0.126, icon: 'local_cafe' },
    ];
    setPlaces({ places });
    mockedNames.mockReturnValue(
      new Map([
        [1, 'Pupusería Victoria'],
        [2, 'Tienda Maxim'],
      ]),
    );

    const { getByTestId } = await renderMap();
    await layOutMap();

    expect(getByTestId('btcmap-label-1')).toBeTruthy();
    expect(getByTestId('btcmap-label-2')).toBeTruthy();
  });

  it('cuts a long name down rather than drawing it across the map', async () => {
    const shop = place(1);
    setPlaces({ places: [shop] });
    mockedNames.mockReturnValue(new Map([[shop.id, 'Pupusería Victoria']]));

    const { getByText, queryByText } = await renderMap();
    await layOutMap();

    expect(getByText('Pupusería Victor\u2026')).toBeTruthy();
    expect(queryByText('Pupusería Victoria')).toBeNull();
  });

  it('reserves for a shortened name only the strip it draws in', async () => {
    // The collision pass and the view have to be handed the same string. Given
    // the whole name the pass measures a box that clamps to the widest a label
    // may be and takes that strip away from the neighbour — while the view
    // draws sixteen characters and leaves most of it empty.
    //
    // These two sit 100dp apart at this region's scale: wider than the box a
    // sixteen-character name needs, narrower than the one the full name claims.
    // Truncate in only one of the two places and the second name disappears.
    const dpToLongitude = REGION.longitudeDelta / 384;
    const places = [
      {
        id: 1,
        latitude: REGION.latitude,
        longitude: REGION.longitude - 50 * dpToLongitude,
        icon: 'local_cafe',
      },
      {
        id: 2,
        latitude: REGION.latitude,
        longitude: REGION.longitude + 50 * dpToLongitude,
        icon: 'local_cafe',
      },
    ];
    setPlaces({ places });
    mockedNames.mockReturnValue(
      new Map([
        [1, 'l'.repeat(60)],
        [2, 'l'.repeat(60)],
      ]),
    );

    const { getByTestId } = await renderMap();
    await layOutMap();

    expect(getByTestId('btcmap-label-1')).toBeTruthy();
    expect(getByTestId('btcmap-label-2')).toBeTruthy();
  });

  it('opens the sheet on the place that was tapped', async () => {
    setPlaces({ places: [place(1)] });
    const { getByTestId } = await renderMap();

    await waitFor(() => expect(capturedSheetProps?.place).toBeNull());
    await fireEvent.press(getByTestId('btcmap-place-1'));

    await waitFor(() => expect((capturedSheetProps?.place as BtcMapPlace)?.id).toBe(1));
  });

  it('starts trusting the device clock once location is granted mid-session', async () => {
    // The opening-hours badge is gated on knowing where the user is; granting
    // permission from the map must not leave that dead until an app restart.
    mockedGetUserRegion.mockImplementation((callback) => callback(REGION));
    const { getByTestId } = await renderMap();

    await waitFor(() => expect(capturedSheetProps?.userLocation).toBeUndefined());

    await fireEvent.press(getByTestId('location-button'));

    await waitFor(() =>
      expect(capturedSheetProps?.userLocation).toEqual({
        latitude: REGION.latitude,
        longitude: REGION.longitude,
      }),
    );
  });
});

describe('MapComponent search', () => {
  it('keeps the search shut until it is asked for', async () => {
    const { getByTestId } = await renderMap();

    await waitFor(() => expect(capturedSearchProps?.isVisible).toBe(false));

    await fireEvent.press(getByTestId('open-place-search'));

    await waitFor(() => expect(capturedSearchProps?.isVisible).toBe(true));
  });

  it('searches the area the map is looking at', async () => {
    await renderMap();

    await waitFor(() =>
      expect(capturedSearchProps?.center).toEqual({
        latitude: REGION.latitude,
        longitude: REGION.longitude,
      }),
    );
    expect(capturedSearchProps?.viewportRadiusKm).toBeGreaterThan(0);
  });

  it("hands the search the phone's own position to measure distances from", async () => {
    // Without it the list has no honest distance to print, so it must arrive
    // rather than be inferred from where the map happens to be pointed.
    mockedGetUserRegion.mockImplementation((callback) => callback(REGION));
    const { getByTestId } = await renderMap();

    await waitFor(() => expect(capturedSearchProps?.userLocation).toBeUndefined());

    await fireEvent.press(getByTestId('location-button'));

    await waitFor(() =>
      expect(capturedSearchProps?.userLocation).toEqual({
        latitude: REGION.latitude,
        longitude: REGION.longitude,
      }),
    );
  });

  it('opens the sheet on the place picked out of the search', async () => {
    const { getByTestId } = await renderMap();

    await waitFor(() => expect(capturedSearchProps).toBeDefined());
    await fireEvent.press(getByTestId('open-place-search'));

    const picked = { ...place(7), name: 'Satoshi Coffee' };
    await act(() => {
      handler<(p: BtcMapPlace) => void>(capturedSearchProps, 'onSelect')(picked);
    });

    // Closed, so the map it just flew to is what the user is left looking at.
    await waitFor(() => expect(capturedSearchProps?.isVisible).toBe(false));

    // But no sheet yet: both are native modals, and iOS silently drops one
    // presented while the other is still dismissing. (The test environment is
    // iOS; Android skips the wait, since its dialogs do not collide.)
    expect(capturedSheetProps?.place).toBeNull();

    await act(() => {
      handler<() => void>(capturedSearchProps, 'onDismiss')();
    });

    await waitFor(() => expect((capturedSheetProps?.place as BtcMapPlace)?.id).toBe(7));
  });

  it('does not open a sheet when the search is dismissed without a pick', async () => {
    const { getByTestId } = await renderMap();

    await waitFor(() => expect(capturedSearchProps).toBeDefined());
    await fireEvent.press(getByTestId('open-place-search'));

    await act(() => {
      handler<() => void>(capturedSearchProps, 'onClose')();
      handler<() => void>(capturedSearchProps, 'onDismiss')();
    });

    await waitFor(() => expect(capturedSearchProps?.isVisible).toBe(false));
    expect(capturedSheetProps?.place).toBeNull();
  });
});

describe('MapComponent category filter', () => {
  const chooseMoney = async () =>
    await act(() => {
      handler<(c: ReadonlySet<string>) => void>(
        capturedFilterProps,
        'onChange',
      )(new Set(['money']));
    });

  it('keeps the filter shut until it is asked for', async () => {
    const { getByTestId } = await renderMap();

    await waitFor(() => expect(capturedFilterProps?.isVisible).toBe(false));

    await fireEvent.press(getByTestId('open-category-filter'));

    await waitFor(() => expect(capturedFilterProps?.isVisible).toBe(true));
  });

  it('draws every pin until a category is chosen', async () => {
    setPlaces({ places: [place(1, 'restaurant'), place(2, 'local_atm')] });
    const { getByTestId } = await renderMap();

    await waitFor(() => expect(getByTestId('btcmap-place-1')).toBeTruthy());
    expect(getByTestId('btcmap-place-2')).toBeTruthy();
  });

  it('drops the pins outside the chosen categories', async () => {
    setPlaces({ places: [place(1, 'restaurant'), place(2, 'local_atm')] });
    const { getByTestId, queryByTestId } = await renderMap();

    await waitFor(() => expect(getByTestId('btcmap-place-1')).toBeTruthy());
    await chooseMoney();

    await waitFor(() => expect(queryByTestId('btcmap-place-1')).toBeNull());
    expect(getByTestId('btcmap-place-2')).toBeTruthy();
  });

  it('puts every pin back when the filter is cleared', async () => {
    setPlaces({ places: [place(1, 'restaurant'), place(2, 'local_atm')] });
    const { getByTestId, queryByTestId } = await renderMap();

    await waitFor(() => expect(getByTestId('btcmap-place-1')).toBeTruthy());
    await chooseMoney();
    await waitFor(() => expect(queryByTestId('btcmap-place-1')).toBeNull());

    await act(() => {
      handler<(c: ReadonlySet<string>) => void>(capturedFilterProps, 'onChange')(new Set());
    });

    await waitFor(() => expect(getByTestId('btcmap-place-1')).toBeTruthy());
  });

  it('says on the button that the map is showing less than everything', async () => {
    // The tint alone does not reach a screen reader, and "why is my shop
    // missing" is exactly the question a forgotten filter creates.
    const { getByTestId } = await renderMap();

    await waitFor(() =>
      expect(getByTestId('open-category-filter').props.accessibilityState).toMatchObject({
        selected: false,
      }),
    );

    await chooseMoney();

    await waitFor(() =>
      expect(getByTestId('open-category-filter').props.accessibilityState).toMatchObject({
        selected: true,
      }),
    );
  });

  it('tells the search what the map is already filtered to', async () => {
    // Otherwise the list contradicts the map it is sitting over.
    setPlaces({ places: [place(1, 'restaurant')] });
    await renderMap();

    await waitFor(() => expect(capturedFilterProps).toBeDefined());
    await chooseMoney();

    await waitFor(() => expect(capturedSearchProps?.categories).toEqual(new Set(['money'])));
  });
});

describe('MapComponent basemap', () => {
  it("hides the basemap's own places so only our pins are on the map", async () => {
    // Apple Maps ignores customMapStyle, so iOS needs the prop; Android needs
    // the style sheet. Dropping either one puts Google's or Apple's own
    // restaurants and shops back next to merchants we actually vouch for.
    await renderMap();

    await waitFor(() => expect(capturedMapProps).toBeDefined());
    expect(capturedMapProps?.showsPointsOfInterests).toBe(false);

    expect(capturedMapProps?.customMapStyle).toBeDefined();
  });

  it("suppresses the basemap's places in both themes", () => {
    // Light shipped as an empty array, so Google drew every default POI; dark
    // only recoloured their labels.
    type Rule = {
      featureType?: string;
      elementType?: string;
      stylers: Record<string, string>[];
    };
    const themes: Rule[][] = [MapStyles.light, MapStyles.dark];

    for (const rules of themes) {
      const hides = (featureType: string, elementType?: string) =>
        rules.some(
          (rule) =>
            rule.featureType === featureType &&
            rule.elementType === elementType &&
            rule.stylers.some((styler) => styler.visibility === 'off'),
        );

      expect(hides('poi', 'labels')).toBe(true);
      expect(hides('poi.business')).toBe(true);
      expect(hides('transit', 'labels')).toBe(true);
    }
  });

  it('quiets the street names the merchant labels have to be read against', () => {
    // Every side street carrying its name is the layer our own labels compete
    // with hardest — same size, same weight, drawn underneath and everywhere.
    // Highways keep theirs: with nothing named at all the map stops being
    // navigable, and a motorway label is rare enough not to crowd a merchant.
    //
    // Android only. iOS draws Apple Maps, which ignores this style sheet and
    // offers no equivalent, so street names stay there — `showsPointsOfInterests`
    // is the only label control MapKit exposes and it does not reach roads.
    type Rule = {
      featureType?: string;
      elementType?: string;
      stylers: Record<string, string>[];
    };
    const themes: Rule[][] = [MapStyles.light, MapStyles.dark];

    for (const rules of themes) {
      const hides = (featureType: string) =>
        rules.some(
          (rule) =>
            rule.featureType === featureType &&
            rule.elementType === 'labels' &&
            rule.stylers.some((styler) => styler.visibility === 'off'),
        );

      expect(hides('road.local')).toBe(true);
      expect(hides('road.arterial')).toBe(true);
      expect(hides('road')).toBe(false);
      expect(hides('road.highway')).toBe(false);
    }
  });
});

describe('MapComponent adding a place', () => {
  it('offers it to a custodial account at level two', async () => {
    const { getByTestId } = await renderMap();

    await waitFor(() => expect(getByTestId('open-add-place')).toBeTruthy());
  });

  it('does not offer it below account level two', async () => {
    // The backend refuses the submission for anything lower, so the button is
    // absent rather than present and failing at the end of a filled-in form.
    mockIsAtLeastLevelTwo = false;
    const { queryByTestId, getByTestId } = await renderMap();

    await waitFor(() => expect(getByTestId('open-place-search')).toBeTruthy());
    expect(queryByTestId('open-add-place')).toBeNull();
  });

  it('does not offer it to a self-custodial account', async () => {
    // The submission goes out through our backend on a Blink session, which a
    // self-custodial account does not have — so the button is absent rather
    // than present and failing at the end of a filled-in form.
    mockIsSelfCustodialAccount = true;
    const { queryByTestId, getByTestId } = await renderMap();

    await waitFor(() => expect(getByTestId('open-place-search')).toBeTruthy());
    expect(queryByTestId('open-add-place')).toBeNull();
  });

  it('does not offer it when nobody is signed in', async () => {
    mockIsAuthed = false;
    const { queryByTestId, getByTestId } = await renderMap();

    await waitFor(() => expect(getByTestId('open-place-search')).toBeTruthy());
    expect(queryByTestId('open-add-place')).toBeNull();
  });

  it('does not offer it while the kill switch is off', async () => {
    // The flag empties the map; leaving the button behind would keep
    // submissions flowing to the backend, which is what the flag exists to stop.
    mockBtcMapPlacesEnabled = false;
    const { queryByTestId, getByTestId } = await renderMap();

    await waitFor(() => expect(getByTestId('open-place-search')).toBeTruthy());
    expect(queryByTestId('open-add-place')).toBeNull();
  });

  it('offers it in a dev build whatever the gates say', async () => {
    // So the flow can be walked through on a debug build without a level-two
    // custodial account behind it. Every gate is shut here, and the button is
    // still there.
    setDevBuild(true);
    mockIsAuthed = false;
    mockIsSelfCustodialAccount = true;
    mockIsAtLeastLevelTwo = false;
    mockBtcMapPlacesEnabled = false;
    const { getByTestId } = await renderMap();

    await waitFor(() => expect(getByTestId('open-add-place')).toBeTruthy());
  });

  it('tells the form a refusal is about the place, not the connection', async () => {
    // A refusal is permanent — "check your connection" would send the user
    // retrying a payload that can never go through. It is our own translated
    // sentence rather than the backend's, which only ever comes back in
    // English, and it goes to the form rather than into a toast: it belongs
    // beside the button that would retry it.
    mockSubmitPlace.mockResolvedValue({ submitted: false, refused: true });
    const { getByTestId } = await renderMap();

    await waitFor(() => expect(getByTestId('open-add-place')).toBeTruthy());
    await fireEvent.press(getByTestId('open-add-place'));

    await waitFor(() => expect(isAddPlaceMounted).toBe(true));
    const sent = await sendFromForm();

    expect(sent.reason).toBe(
      'BTC Map could not accept this place — it may already be on the map. Nothing was changed.',
    );
    expect(mockToastShow).not.toHaveBeenCalled();
    // Still open: the typed place is the user's to fix or abandon.
    expect(isAddPlaceMounted).toBe(true);
  });

  it('hands the map over to the pin, and takes the reading controls off it', async () => {
    // Searching and filtering are about reading the map; neither belongs over
    // one that is being aimed.
    const { getByTestId, queryByTestId } = await renderMap();

    await waitFor(() => expect(getByTestId('open-add-place')).toBeTruthy());
    await fireEvent.press(getByTestId('open-add-place'));

    await waitFor(() => expect(getByTestId('place-pin')).toBeTruthy());
    expect(queryByTestId('open-place-search')).toBeNull();
    expect(queryByTestId('open-category-filter')).toBeNull();
    expect(queryByTestId('open-add-place')).toBeNull();
  });

  it('puts the pin and the form up together, on the one screen', async () => {
    // Where a place is and what it is are one question. Asking the second only
    // after the first has been answered and put away is what this replaced.
    const { getByTestId } = await renderMap();

    await waitFor(() => expect(getByTestId('open-add-place')).toBeTruthy());
    await fireEvent.press(getByTestId('open-add-place'));

    await waitFor(() => expect(isAddPlaceMounted).toBe(true));
    expect(getByTestId('place-pin')).toBeTruthy();
  });

  it('keeps the form pointed at the centre of the map as the map is panned', async () => {
    // The pin is drawn at the centre of the map view and never moves, so the
    // region's centre is where it is pointing — no measuring, no conversion.
    // The map moves under an open form now, so this has to keep up with it:
    // the row showing the coordinates and the request carry the same place.
    const { getByTestId } = await renderMap();

    await waitFor(() => expect(getByTestId('open-add-place')).toBeTruthy());
    await fireEvent.press(getByTestId('open-add-place'));

    await waitFor(() => expect(isAddPlaceMounted).toBe(true));
    expect(capturedAddPlaceProps?.location).toEqual({
      latitude: REGION.latitude,
      longitude: REGION.longitude,
    });

    const moved = { ...REGION, latitude: 13.496743, longitude: -89.439462 };
    await act(() => {
      handler<(r: Region) => void>(capturedMapProps, 'onRegionChangeComplete')(moved);
    });

    await waitFor(() =>
      expect(capturedAddPlaceProps?.location).toEqual({
        latitude: moved.latitude,
        longitude: moved.longitude,
      }),
    );
  });

  it('fixes the pin to the place once the form has taken its location', async () => {
    // The second step sends the coordinate Continue took. A crosshair at the
    // map's centre, still asking to be moved, would follow a pan to a door that
    // is not the one being sent — so the pin becomes a marker on the place.
    const { getByTestId, queryByTestId, queryByText } = await renderMap();

    await waitFor(() => expect(getByTestId('open-add-place')).toBeTruthy());
    await fireEvent.press(getByTestId('open-add-place'));
    await waitFor(() => expect(getByTestId('place-pin')).toBeTruthy());
    expect(queryByTestId('pinned-place-pin')).toBeNull();

    const onPin = capturedAddPlaceProps?.onPin as (location: unknown) => void;
    await act(() => onPin({ latitude: REGION.latitude, longitude: REGION.longitude }));

    await waitFor(() => expect(getByTestId('pinned-place-pin')).toBeTruthy());
    expect(queryByTestId('place-pin')).toBeNull();
    expect(queryByText('Move the map to put the pin on the place')).toBeNull();

    // Back on the details the map is the control for the pin again.
    await act(() => onPin(null));
    await waitFor(() => expect(getByTestId('place-pin')).toBeTruthy());
    expect(queryByTestId('pinned-place-pin')).toBeNull();
  });

  it('aims the pin afresh on the next attempt, not where the last one fixed it', async () => {
    const { getByTestId, queryByTestId } = await renderMap();

    await waitFor(() => expect(getByTestId('open-add-place')).toBeTruthy());
    await fireEvent.press(getByTestId('open-add-place'));
    await waitFor(() => expect(isAddPlaceMounted).toBe(true));
    await act(() =>
      handler<(location: unknown) => void>(
        capturedAddPlaceProps,
        'onPin',
      )({
        latitude: REGION.latitude,
        longitude: REGION.longitude,
      }),
    );
    await act(() => {
      handler<() => void>(capturedAddPlaceProps, 'onClose')();
    });

    await fireEvent.press(getByTestId('open-add-place'));
    await waitFor(() => expect(getByTestId('place-pin')).toBeTruthy());
    expect(queryByTestId('pinned-place-pin')).toBeNull();
  });

  it('abandons the whole thing on cancel', async () => {
    const { getByTestId, queryByTestId } = await renderMap();

    await waitFor(() => expect(getByTestId('open-add-place')).toBeTruthy());
    await fireEvent.press(getByTestId('open-add-place'));
    await act(() => {
      handler<() => void>(capturedAddPlaceProps, 'onClose')();
    });

    await waitFor(() => expect(getByTestId('open-add-place')).toBeTruthy());
    expect(queryByTestId('place-pin')).toBeNull();
    expect(isAddPlaceMounted).toBe(false);
  });

  it('leaves the pins alone while one is being placed', async () => {
    // A tap on the map is aiming at that point, not asking about what is
    // already on it.
    setPlaces({ places: [place(1)] });
    const { getByTestId } = await renderMap();

    await waitFor(() => expect(getByTestId('open-add-place')).toBeTruthy());
    await fireEvent.press(getByTestId('open-add-place'));
    await fireEvent.press(getByTestId('btcmap-place-1'));

    await waitFor(() => expect(getByTestId('place-pin')).toBeTruthy());
    expect(capturedSheetProps?.place).toBeNull();
  });

  it('flies to a cluster that is tapped', async () => {
    // The anchor for the test below: a cluster press does move the camera, so
    // that press going nowhere while the pin is out means something.
    setPlaces({ places: [place(1), place(2), place(3)] });
    const { getAllByTestId } = await renderMap();

    await waitFor(() => expect(getAllByTestId(/^btcmap-cluster-/)).toHaveLength(1));
    await fireEvent.press(getAllByTestId(/^btcmap-cluster-/)[0]);

    expect(mockAnimateToRegion).toHaveBeenCalled();
  });

  it('leaves the clusters alone while a pin is being placed', async () => {
    // Same reason the pins go quiet: a tap while aiming is aiming, and flying
    // off to a cluster takes the map off whatever was under the pin.
    setPlaces({ places: [place(1), place(2), place(3)] });
    const { getAllByTestId, getByTestId } = await renderMap();

    await waitFor(() => expect(getByTestId('open-add-place')).toBeTruthy());
    await fireEvent.press(getByTestId('open-add-place'));

    await waitFor(() => expect(getByTestId('place-pin')).toBeTruthy());
    mockAnimateToRegion.mockClear();
    await fireEvent.press(getAllByTestId(/^btcmap-cluster-/)[0]);

    expect(mockAnimateToRegion).not.toHaveBeenCalled();
    expect(getByTestId('place-pin')).toBeTruthy();
  });

  it('gives the form the camera it has settled on, not one still in flight', async () => {
    // A fling reports the camera for the whole of the movement and settles only
    // at the end. The form used to be opened by a tap and read the moving
    // camera, so that the place landed where the map was going rather than
    // where it had been. The form is now on screen with the coordinates on it
    // throughout, so the rule flips: what is submitted has to be what that row
    // is showing, and the row can only show a camera that has come to rest.
    const { getByTestId } = await renderMap();

    await waitFor(() => expect(getByTestId('open-add-place')).toBeTruthy());
    await fireEvent.press(getByTestId('open-add-place'));
    await waitFor(() => expect(isAddPlaceMounted).toBe(true));

    const moving = { ...REGION, latitude: 13.496743, longitude: -89.439462 };
    await act(() => {
      handler<(r: Region) => void>(capturedMapProps, 'onRegionChange')(moving);
    });

    expect(capturedAddPlaceProps?.location).toEqual({
      latitude: REGION.latitude,
      longitude: REGION.longitude,
    });

    await act(() => {
      handler<(r: Region) => void>(capturedMapProps, 'onRegionChangeComplete')(moving);
    });

    await waitFor(() =>
      expect(capturedAddPlaceProps?.location).toEqual({
        latitude: moving.latitude,
        longitude: moving.longitude,
      }),
    );
  });

  it('closes the form and says thanks once BTC Map has the place', async () => {
    mockSubmitPlace.mockResolvedValue({ submitted: true });
    const { getByTestId } = await renderMap();

    await waitFor(() => expect(getByTestId('open-add-place')).toBeTruthy());
    await fireEvent.press(getByTestId('open-add-place'));

    await waitFor(() => expect(isAddPlaceMounted).toBe(true));
    await act(async () => {
      await handler<(s: unknown) => Promise<void>>(
        capturedAddPlaceProps,
        'onSubmit',
      )({
        name: 'Hope House',
        category: 'cafes',
        latitude: REGION.latitude,
        longitude: REGION.longitude,
      });
    });

    expect(mockSubmitPlace).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Hope House', category: 'cafes' }),
      expect.any(String),
    );
    await waitFor(() =>
      expect(mockToastShow).toHaveBeenCalledWith(expect.objectContaining({ type: 'success' })),
    );
    // Closed by the form, which slides out on the null and then asks to be
    // taken away — not pulled out from under it here, in the frame the answer
    // arrived.
    expect(isAddPlaceMounted).toBe(true);
    await act(() => {
      handler<() => void>(capturedAddPlaceProps, 'onClose')();
    });
    await waitFor(() => expect(isAddPlaceMounted).toBe(false));
  });

  it('keeps the form open when the place could not be sent, so a retry resends the same submission', async () => {
    // A retry of the same attempt must carry the same submissionId: that is
    // the idempotency key the backend deduplicates on.
    mockSubmitPlace.mockResolvedValue({ submitted: false, refused: false });
    const { getByTestId } = await renderMap();

    await waitFor(() => expect(getByTestId('open-add-place')).toBeTruthy());
    await fireEvent.press(getByTestId('open-add-place'));

    await waitFor(() => expect(isAddPlaceMounted).toBe(true));

    const first = await sendFromForm();

    // A request that never got an answer carries no reason of its own, so the
    // form is given the generic one rather than nothing.
    expect(first.reason).toBe('The place could not be sent. Check your connection and try again.');
    expect(mockToastShow).not.toHaveBeenCalled();
    expect(isAddPlaceMounted).toBe(true);

    await sendFromForm();

    expect(mockSubmitPlace).toHaveBeenCalledTimes(2);
    expect(mockSubmitPlace.mock.calls[0][1]).toEqual(mockSubmitPlace.mock.calls[1][1]);
  });

  it('mints a fresh submission id for a new attempt', async () => {
    mockSubmitPlace.mockResolvedValue({ submitted: false, refused: false });
    const { getByTestId } = await renderMap();
    const submission = {
      name: 'Hope House',
      category: 'cafes',
      latitude: REGION.latitude,
      longitude: REGION.longitude,
    };

    await waitFor(() => expect(getByTestId('open-add-place')).toBeTruthy());
    await fireEvent.press(getByTestId('open-add-place'));

    await waitFor(() => expect(isAddPlaceMounted).toBe(true));
    await act(async () => {
      await handler<(s: unknown) => Promise<void>>(capturedAddPlaceProps, 'onSubmit')(submission);
    });

    // Abandon the attempt and start another one.
    await act(() => {
      handler<() => void>(capturedAddPlaceProps, 'onClose')();
    });
    await fireEvent.press(getByTestId('open-add-place'));

    await waitFor(() => expect(isAddPlaceMounted).toBe(true));
    await act(async () => {
      await handler<(s: unknown) => Promise<void>>(capturedAddPlaceProps, 'onSubmit')(submission);
    });

    expect(mockSubmitPlace).toHaveBeenCalledTimes(2);
    expect(mockSubmitPlace.mock.calls[0][1]).not.toEqual(mockSubmitPlace.mock.calls[1][1]);
  });

  it("does not let an abandoned attempt's answer land on the next place", async () => {
    // The send outlives the form it was typed into. When it finally answers,
    // the form on screen may be a different place's — which it must not close,
    // and must not report a failure over.
    let landAbandoned: ((outcome: unknown) => void) | undefined;
    mockSubmitPlace.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          landAbandoned = resolve;
        }),
    );
    const { getByTestId } = await renderMap();

    await waitFor(() => expect(getByTestId('open-add-place')).toBeTruthy());
    await fireEvent.press(getByTestId('open-add-place'));
    await waitFor(() => expect(isAddPlaceMounted).toBe(true));

    const abandoned: { reason?: string | null } = {};
    const inFlight = handler<SendPlace>(
      capturedAddPlaceProps,
      'onSubmit',
    )(SUBMISSION).then((reason) => {
      abandoned.reason = reason;
    });
    await waitFor(() => expect(mockSubmitPlace).toHaveBeenCalledTimes(1));

    // Give up on it and start describing somewhere else.
    await act(() => {
      handler<() => void>(capturedAddPlaceProps, 'onClose')();
    });
    await fireEvent.press(getByTestId('open-add-place'));
    await waitFor(() => expect(isAddPlaceMounted).toBe(true));

    await act(async () => {
      landAbandoned?.({ submitted: true });
      await inFlight;
    });

    // The place being described now is still on screen, and the abandoned
    // attempt reported nothing to it. The success itself is still announced,
    // though: the place is on its way to BTC Map either way, and an
    // unannounced success invites a resubmission under a new submission id,
    // which the backend can no longer deduplicate.
    expect(isAddPlaceMounted).toBe(true);
    expect(mockToastShow).toHaveBeenCalledWith(expect.objectContaining({ type: 'success' }));
    expect(abandoned.reason).toBeNull();
  });

  it("does not leave an abandoned attempt's id behind for the next place", async () => {
    // Minting the id is a round trip of its own, and the attempt can be given
    // up during it. The id must not be written down afterwards: the backend
    // deduplicates on it, so the next place would arrive as an edit of the one
    // that was abandoned — the wrong shop, overwritten.
    const abandonedBytes = new Uint8Array(16).fill(7);
    let mintAbandoned: ((bytes: Uint8Array) => void) | undefined;
    mockedSecureRandom.mockImplementationOnce(
      () =>
        new Promise<Uint8Array>((resolve) => {
          mintAbandoned = resolve;
        }),
    );
    const { getByTestId } = await renderMap();

    await waitFor(() => expect(getByTestId('open-add-place')).toBeTruthy());
    await fireEvent.press(getByTestId('open-add-place'));
    await waitFor(() => expect(isAddPlaceMounted).toBe(true));

    const inFlight = handler<SendPlace>(capturedAddPlaceProps, 'onSubmit')(SUBMISSION);
    await waitFor(() => expect(mintAbandoned).toBeDefined());

    // Given up on while the id was still being minted.
    await act(() => {
      handler<() => void>(capturedAddPlaceProps, 'onClose')();
    });
    await fireEvent.press(getByTestId('open-add-place'));
    await waitFor(() => expect(isAddPlaceMounted).toBe(true));

    await act(async () => {
      mintAbandoned?.(abandonedBytes);
      await inFlight;
    });

    // Nothing was sent for the attempt that was walked away from.
    expect(mockSubmitPlace).not.toHaveBeenCalled();

    await sendFromForm();

    expect(mockSubmitPlace).toHaveBeenCalledTimes(1);
    expect(mockSubmitPlace.mock.calls[0][1]).not.toEqual(uuidv4({ random: abandonedBytes }));
  });

  it('says thanks even when the attempt was given up before the answer arrived', async () => {
    // Closing the form mid-flight does not unsend the request: the place may
    // still reach BTC Map. If that landing is kept quiet, the user believes
    // the add failed and does it again — under a fresh submission id, so the
    // backend's deduplication no longer recognises it as the same place.
    let land: ((outcome: unknown) => void) | undefined;
    mockSubmitPlace.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          land = resolve;
        }),
    );
    const { getByTestId } = await renderMap();

    await waitFor(() => expect(getByTestId('open-add-place')).toBeTruthy());
    await fireEvent.press(getByTestId('open-add-place'));
    await waitFor(() => expect(isAddPlaceMounted).toBe(true));

    const inFlight = handler<SendPlace>(capturedAddPlaceProps, 'onSubmit')(SUBMISSION);
    await waitFor(() => expect(mockSubmitPlace).toHaveBeenCalledTimes(1));

    await act(() => {
      handler<() => void>(capturedAddPlaceProps, 'onClose')();
    });

    await act(async () => {
      land?.({ submitted: true });
      await inFlight;
    });

    expect(mockToastShow).toHaveBeenCalledWith(expect.objectContaining({ type: 'success' }));
  });

  it('takes the pin off the map once BTC Map has the place', async () => {
    // Leaving the attempt open would let a second send reuse its submissionId,
    // which the backend takes as an edit of the place it just accepted — and
    // would leave a pin aimed at a place that is already on its way.
    let land: ((outcome: unknown) => void) | undefined;
    mockSubmitPlace.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          land = resolve;
        }),
    );
    const { getByTestId, queryByTestId } = await renderMap();

    await waitFor(() => expect(getByTestId('open-add-place')).toBeTruthy());
    await fireEvent.press(getByTestId('open-add-place'));
    await waitFor(() => expect(isAddPlaceMounted).toBe(true));

    const inFlight = handler<SendPlace>(capturedAddPlaceProps, 'onSubmit')(SUBMISSION);
    await waitFor(() => expect(mockSubmitPlace).toHaveBeenCalledTimes(1));

    // The map is still there to be panned while the send is out, so the pin is
    // still on it.
    expect(getByTestId('place-pin')).toBeTruthy();

    const sent: { reason?: string | null } = {};
    await act(async () => {
      land?.({ submitted: true });
      sent.reason = await inFlight;
    });

    expect(mockToastShow).toHaveBeenCalledWith(expect.objectContaining({ type: 'success' }));
    // The null is what tells the form to slide out; its close is what ends
    // the attempt and takes the pin with it.
    expect(sent.reason).toBeNull();
    await act(() => {
      handler<() => void>(capturedAddPlaceProps, 'onClose')();
    });
    await waitFor(() => expect(queryByTestId('place-pin')).toBeNull());
    expect(isAddPlaceMounted).toBe(false);
  });

  it('tells the form when the submission id could not be minted', async () => {
    // No id, no send: without the idempotency key the backend cannot
    // deduplicate, so the place must not go out without one — and the form
    // must say why nothing happened rather than sit there looking untouched.
    mockedSecureRandom.mockRejectedValueOnce(new Error('no CSPRNG'));
    const { getByTestId } = await renderMap();

    await waitFor(() => expect(getByTestId('open-add-place')).toBeTruthy());
    await fireEvent.press(getByTestId('open-add-place'));
    await waitFor(() => expect(isAddPlaceMounted).toBe(true));

    const sent = await sendFromForm();

    // What failed is the device's CSPRNG, not the connection — the form gets
    // the generic error rather than connection advice that cannot apply, and
    // the failure is reported rather than swallowed.
    expect(sent.reason).toBe('There was an error.\nPlease try again later.');
    expect(mockReportError).toHaveBeenCalledWith('mintBtcMapSubmissionId', expect.any(Error));
    expect(mockSubmitPlace).not.toHaveBeenCalled();
    expect(isAddPlaceMounted).toBe(true);
  });
});

describe('MapComponent add-place tab bar', () => {
  const tabBarStyles = () =>
    mockSetOptions.mock.calls
      .map(([options]) => (options as { tabBarStyle?: unknown }).tabBarStyle)
      .filter((style) => style !== undefined);

  it('takes the tab bar away while a place is being added', async () => {
    // The panel has no window of its own — the map above it has to stay
    // pannable — so covering the bar the way the place sheet's window does
    // means hiding it rather than drawing over it.
    const { getByTestId } = await renderMap();

    await waitFor(() => expect(getByTestId('open-add-place')).toBeTruthy());
    // The screen owns the option the whole time it is mounted rather than only
    // while the panel is up — that is what keeps the bar following the theme
    // afterwards — so what stands before the panel opens is the navigator's
    // own style, not nothing.
    expect(tabBarStyles().at(-1)).toEqual({ backgroundColor: 'light' });

    await fireEvent.press(getByTestId('open-add-place'));

    await waitFor(() => expect(tabBarStyles()).toContainEqual({ display: 'none' }));
  });

  it('restores the bar laid over the map, as the navigator gives it to this tab', async () => {
    renderMap();

    await waitFor(() => expect(tabBarStyles()).toHaveLength(1));
    expect(mockUseBottomTabBarStyle).toHaveBeenCalledWith({ overContent: true });
    expect(mockUseBottomTabBarStyle).not.toHaveBeenCalledWith(undefined);
  });

  it("puts the bar back with the navigator's own style, not with nothing", async () => {
    // `setOptions` merges over the navigator's `screenOptions` rather than
    // falling back to them, so restoring by clearing the key would leave an
    // unstyled bar behind.
    const { getByTestId } = await renderMap();

    await waitFor(() => expect(getByTestId('open-add-place')).toBeTruthy());
    await fireEvent.press(getByTestId('open-add-place'));
    await waitFor(() => expect(tabBarStyles()).toContainEqual({ display: 'none' }));

    await act(() => handler<() => void>(capturedAddPlaceProps, 'onClose')());

    await waitFor(() => {
      const restored = tabBarStyles().at(-1);
      expect(restored).not.toEqual({ display: 'none' });
      expect(restored).toBeTruthy();
    });
  });

  it('follows the theme afterwards rather than holding the one it closed in', async () => {
    // `setOptions` beats `screenOptions` and lasts as long as the screen, so a
    // bar put back from a cleanup keeps whatever style was current at that
    // instant. Switch to dark in Settings afterwards and every other tab
    // repaints from the navigator while the map's stays light.
    const { getByTestId, rerender } = await renderMap();

    await waitFor(() => expect(getByTestId('open-add-place')).toBeTruthy());
    await fireEvent.press(getByTestId('open-add-place'));
    await waitFor(() => expect(tabBarStyles()).toContainEqual({ display: 'none' }));
    await act(() => handler<() => void>(capturedAddPlaceProps, 'onClose')());

    mockTabBarStyle = { backgroundColor: 'dark' };
    await rerender(
      <ContextForScreen>
        <MapComponent
          userLocation={REGION}
          setPermissionsStatus={jest.fn()}
          alertOnLocationError={jest.fn()}
        />
      </ContextForScreen>,
    );

    await waitFor(() => expect(tabBarStyles().at(-1)).toEqual({ backgroundColor: 'dark' }));
  });

  it('writes nothing to the screen once it has been torn down mid-add', async () => {
    const { getByTestId, unmount } = await renderMap();

    await waitFor(() => expect(getByTestId('open-add-place')).toBeTruthy());
    await fireEvent.press(getByTestId('open-add-place'));
    await waitFor(() => expect(tabBarStyles()).toContainEqual({ display: 'none' }));

    const written = mockSetOptions.mock.calls.length;
    await unmount();

    // Nothing on the way out: there is no screen left to put a bar back on.
    expect(mockSetOptions.mock.calls).toHaveLength(written);
  });
});

describe('MapComponent add-place drafts', () => {
  it('keeps what has been typed while the pin is moved', async () => {
    // Panning corrects one of the answers rather than starting again, so the
    // form that is still there is the same one, still filled in. A remount is
    // what would empty it, and the map moving must not cause one.
    const { getByTestId } = await renderMap();

    await waitFor(() => expect(getByTestId('open-add-place')).toBeTruthy());
    await fireEvent.press(getByTestId('open-add-place'));

    await waitFor(() => expect(isAddPlaceMounted).toBe(true));
    const mountsBefore = addPlaceMountCount;

    const moved = { ...REGION, latitude: 13.496743, longitude: -89.439462 };
    await act(() => {
      handler<(r: Region) => void>(capturedMapProps, 'onRegionChangeComplete')(moved);
    });

    await waitFor(() =>
      expect(capturedAddPlaceProps?.location).toEqual({
        latitude: moved.latitude,
        longitude: moved.longitude,
      }),
    );
    expect(addPlaceMountCount).toBe(mountsBefore);
  });

  it('does not carry an abandoned place into the next one', async () => {
    // Closing abandons the place, and unmounting the form is what throws away
    // what had been typed about it. It must not turn up in the next attempt.
    const { getByTestId } = await renderMap();

    await waitFor(() => expect(getByTestId('open-add-place')).toBeTruthy());
    await fireEvent.press(getByTestId('open-add-place'));

    await waitFor(() => expect(isAddPlaceMounted).toBe(true));
    const mountsBefore = addPlaceMountCount;

    await act(() => {
      handler<() => void>(capturedAddPlaceProps, 'onClose')();
    });
    await waitFor(() => expect(isAddPlaceMounted).toBe(false));

    await fireEvent.press(getByTestId('open-add-place'));

    await waitFor(() => expect(isAddPlaceMounted).toBe(true));
    expect(addPlaceMountCount).toBeGreaterThan(mountsBefore);
  });
});
