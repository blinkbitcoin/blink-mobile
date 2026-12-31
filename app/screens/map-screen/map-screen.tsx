import type { LatLng } from '@app/btcmap';
import MapComponent from '@app/components/map-component';
import { useDevScenario } from '@app/config/dev-scenario';
import { useRegionQuery } from '@app/graphql/generated';
import useDeviceLocation from '@app/hooks/use-device-location';
import { useI18nContext } from '@app/i18n/i18n-react';
import Geolocation from '@react-native-community/geolocation';
import type { CountryCode } from 'libphonenumber-js/mobile';
import * as React from 'react';
// eslint-disable-next-line react-native/split-platform-components
import { Alert, useWindowDimensions } from 'react-native';
import type { Region } from 'react-native-maps';
import { check, type PermissionStatus, RESULTS } from 'react-native-permissions';

import countryCodes from '../../../utils/countryInfo.json';
import { Screen } from '../../components/screen';
import { getUserRegion, LOCATION_PERMISSION } from './functions';

const EL_ZONTE_COORDS = {
  latitude: 13.496743,
  longitude: -89.439462,
  latitudeDelta: 0.02,
  longitudeDelta: 0.02,
};

// essentially calculates zoom for location being set based on country
const LATITUDE_DELTA = 15; // <-- decrease for more zoom

/** Read per render rather than once at import: the window is not a constant on a device
 *  that rotates, and a span measured against the wrong aspect ratio zooms to the wrong
 *  area. */
const longitudeDeltaFor = (width: number, height: number): number =>
  LATITUDE_DELTA * (width / height);

Geolocation.setRNConfiguration({
  skipPermissionRequests: true,
  enableBackgroundLocationUpdates: false,
  authorizationLevel: 'whenInUse',
  locationProvider: 'auto',
});

/**
 * Merchants that take bitcoin, from BTC Map (https://btcmap.org) — the
 * community-maintained OpenStreetMap overlay the wider bitcoin ecosystem
 * already uses. We read it; nothing here writes back to it.
 */
export const MapScreen: React.FC = () => {
  const { countryCode, loading } = useDeviceLocation();
  const { data: lastRegion, error: lastRegionError } = useRegionQuery();
  const devScenario = useDevScenario();
  const isDevRegionError = __DEV__ && devScenario === 'map:region-error';
  const { LL } = useI18nContext();
  const { width, height } = useWindowDimensions();
  const longitudeDelta = longitudeDeltaFor(width, height);

  const [initialLocation, setInitialLocation] = React.useState<Region>();
  const [userCoords, setUserCoords] = React.useState<LatLng>();
  const [isInitializing, setInitializing] = React.useState(true);
  const [permissionsStatus, setPermissionsStatus] = React.useState<PermissionStatus>();

  // On screen load, check (NOT request) if location permissions are given
  React.useEffect(() => {
    (async () => {
      const status = await check(LOCATION_PERMISSION);
      setPermissionsStatus(status);
      if (status === RESULTS.GRANTED) {
        getUserRegion(async (region) => {
          if (region) {
            setInitialLocation(region);
            setUserCoords({ latitude: region.latitude, longitude: region.longitude });
          } else {
            setInitializing(false);
          }
        });
      } else {
        setInitializing(false);
      }
    })();
  }, []);

  const alertOnLocationError = React.useCallback(() => {
    Alert.alert(LL.common.error(), LL.MapScreen.error());
  }, [LL]);

  React.useEffect(() => {
    if (lastRegionError || isDevRegionError) {
      // oxlint-disable-next-line react/set-state-in-effect -- re-applies the fallback each time the error or the alert callback changes, alongside the Alert side effect; moving it into render changes when it re-applies (and loops while LL is unstable)
      setInitializing(false);
      setInitialLocation(EL_ZONTE_COORDS);
      alertOnLocationError();
    }
  }, [lastRegionError, isDevRegionError, alertOnLocationError]);

  /** Picks the starting region once, the first time everything it depends on is known;
   *  set during render rather than in an effect so no frame commits without it. */
  if (lastRegion && !isInitializing && !loading && !initialLocation) {
    if (lastRegion.region) {
      const { latitude, longitude, latitudeDelta, longitudeDelta } = lastRegion.region;
      const region: Region = {
        latitude,
        longitude,
        latitudeDelta,
        longitudeDelta,
      };
      setInitialLocation(region);
    } else {
      const countryCodesToCoords: {
        data: Record<CountryCode, { lat: number; lng: number }>;
      } = JSON.parse(JSON.stringify(countryCodes));
      /** No resolved country (e.g. Anon Mode) falls through to the default coords. */
      const countryCoords: { lat: number; lng: number } | undefined = countryCode
        ? countryCodesToCoords.data[countryCode]
        : undefined;
      if (countryCoords) {
        const region: Region = {
          latitude: countryCoords.lat,
          longitude: countryCoords.lng,
          latitudeDelta: LATITUDE_DELTA,
          longitudeDelta,
        };
        setInitialLocation(region);
      } else {
        setInitialLocation(EL_ZONTE_COORDS);
      }
    }
  }

  return (
    <Screen edges={['left', 'right']}>
      {initialLocation && (
        <MapComponent
          userLocation={initialLocation}
          userCoords={userCoords}
          permissionsStatus={permissionsStatus}
          setPermissionsStatus={setPermissionsStatus}
          alertOnLocationError={alertOnLocationError}
        />
      )}
    </Screen>
  );
};
