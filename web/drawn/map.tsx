// react-native-maps in a page: no tiles (no outside host is reached), but a real projection, so
// pins, clusters and labels land where a map of this region would put them.
import * as React from 'react';
import { View } from 'react-native-web';

type Region = {
  latitude: number;
  longitude: number;
  latitudeDelta: number;
  longitudeDelta: number;
};
const y = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
const lat = (v: number) => (Math.atan(Math.exp(v)) * 360) / Math.PI - 90;
type LayoutEvent = { nativeEvent: { layout: { width: number; height: number } } };
type MapProps = {
  children?: React.ReactNode;
  style?: unknown;
  testID?: string;
  initialRegion?: Region;
  showsUserLocation?: boolean;
  onLayout?: (event: LayoutEvent) => void;
  onRegionChange?: (region: Region, details: object) => void;
  onRegionChangeComplete?: (region: Region, details: object) => void;
  onMapReady?: () => void;
};
type Place = { latitude: number; longitude: number };
type MarkerProps = {
  children?: React.ReactNode;
  coordinate: Place;
  anchor?: { x: number; y: number };
  onPress?: () => void;
  testID?: string;
  accessibilityLabel?: string;
};
type Shown = { region: Region; width: number; height: number };
const Here = React.createContext<((c: Place) => { x: number; y: number }) | null>(null);

/** The region a map of this shape shows: at least what was asked, the other way made longer. */
const fitted = (r: Region, w: number, h: number): Region => {
  const span = y(r.latitude + r.latitudeDelta / 2) - y(r.latitude - r.latitudeDelta / 2);
  const perPoint = Math.max((r.longitudeDelta * Math.PI) / 180 / w, span / h);
  const mid = y(r.latitude);
  return {
    latitude: r.latitude,
    longitude: r.longitude,
    longitudeDelta: (perPoint * w * 180) / Math.PI,
    latitudeDelta: lat(mid + (perPoint * h) / 2) - lat(mid - (perPoint * h) / 2),
  };
};

const MapView = React.forwardRef(function MapView(
  {
    children,
    style,
    onLayout,
    initialRegion,
    onRegionChange,
    onRegionChangeComplete,
    showsUserLocation,
    onMapReady,
    testID,
  }: MapProps,
  ref: React.Ref<object>,
) {
  const [shown, setShown] = React.useState<Shown | null>(null);
  const now = React.useRef<Shown | null>(null);
  const go = (region: Region, width: number, height: number, tell = true) => {
    const next = { region: fitted(region, width, height), width, height };
    now.current = next;
    setShown(next);
    if (tell) {
      onRegionChange?.(next.region, {});
      onRegionChangeComplete?.(next.region, {});
    }
  };
  React.useImperativeHandle(ref, () => ({
    animateToRegion: (r: Region) => now.current && go(r, now.current.width, now.current.height),
    animateCamera: () => {},
    getMapBoundaries: async () => ({}),
  }));
  const project = (c: Place) => {
    const { region: r, width: w, height: h } = shown as Shown;
    const top = y(r.latitude + r.latitudeDelta / 2);
    const bottom = y(r.latitude - r.latitudeDelta / 2);
    return {
      x: ((c.longitude - r.longitude) / r.longitudeDelta + 0.5) * w,
      y: ((top - y(c.latitude)) / (top - bottom)) * h,
    };
  };
  const me = shown && initialRegion ? project(initialRegion) : null;
  return (
    <View
      testID={testID}
      style={[style, { backgroundColor: '#e8e6e1', overflow: 'hidden' }]}
      onLayout={(e: LayoutEvent) => {
        onLayout?.(e);
        const { width, height } = e.nativeEvent.layout;
        if (width && height && initialRegion) {
          go(now.current?.region ?? initialRegion, width, height);
          onMapReady?.();
        }
      }}
    >
      <View
        style={{
          position: 'absolute',
          inset: 0,
          backgroundImage:
            'linear-gradient(#dcd9d2 1px,transparent 1px),linear-gradient(90deg,#dcd9d2 1px,transparent 1px)',
          backgroundSize: '48px 48px',
        }}
        dataSet={{ placeholder: 'map-tiles' }}
      />
      {shown && (
        <Here.Provider value={project}>
          {children}
          {showsUserLocation && me && (
            <View
              style={{
                position: 'absolute',
                left: me.x - 9,
                top: me.y - 9,
                width: 18,
                height: 18,
                borderRadius: 9,
                backgroundColor: '#4285f4',
                borderWidth: 2,
                borderColor: '#fff',
              }}
            />
          )}
        </Here.Provider>
      )}
    </View>
  );
});
export const Marker = React.forwardRef(function Marker(
  {
    coordinate,
    anchor = { x: 0.5, y: 1 },
    children,
    onPress,
    testID,
    accessibilityLabel,
  }: MarkerProps,
  ref: React.Ref<object>,
) {
  const project = React.useContext(Here);
  React.useImperativeHandle(ref, () => ({
    redraw: () => {},
    showCallout: () => {},
    hideCallout: () => {},
  }));
  if (!project) return null;
  const at = project(coordinate);
  return (
    <View
      testID={testID}
      accessibilityLabel={accessibilityLabel}
      onClick={onPress}
      style={{
        position: 'absolute',
        left: at.x,
        top: at.y,
        transform: `translate(${-anchor.x * 100}%, ${-anchor.y * 100}%)`,
        cursor: 'pointer',
      }}
    >
      {children}
    </View>
  );
});
export const PROVIDER_GOOGLE = 'google';
export default MapView;
