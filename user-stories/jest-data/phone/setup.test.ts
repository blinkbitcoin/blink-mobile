/*
 * Which library gives the app the virtual phone's version of itself (setup.ts). Jest does not
 * measure the file it sets tests up with, so this holds it: every library it names is here,
 * and each is seen to be the phone's own by something only the phone's does.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { phone } from './phone';
import { outOfTheBox } from './testing';

// biome-ignore lint/suspicious/noExplicitAny: every library has a type of its own, and each check reads another part of one
type Library = any;
const stand = (file: string) => jest.requireActual(`./${file}`);
/** A library that only draws: each part of it is a plain view that carries its name. */
const draws = (part: string, name: string) => (library: Library) =>
  expect(library[part].displayName).toBe(name);
/** Nobody simulated this member, and only the phone's version says so. */
const failsByName = (library: object, name: string) =>
  expect(() => (library as Record<string, unknown>)[name]).toThrow(`${name} is not simulated`);
const { Component } = jest.requireActual('react');
const isComponent = (type: { prototype: object }, ...methods: string[]) => {
  expect(type.prototype).toBeInstanceOf(Component);
  for (const method of methods) expect(type.prototype).toHaveProperty(method);
};

const same =
  (file: string, name: string, pick = (library: Library) => library) =>
  (library: Library) =>
    expect(pick(library)).toBe(stand(file)[name]);
const byDefault = (library: Library) => library.default;

/** Each library setup.ts names, and what shows that the app gets the phone's. */
const LIBRARIES: Record<string, (library: Library) => void> = {
  '@react-native-async-storage/async-storage': same('storage', 'asyncStorage'),
  'react-native-keychain': same('storage', 'keychain'),
  'react-native-secure-key-store': same('storage', 'secureKeyStore'),
  '@react-native-clipboard/clipboard': same('storage', 'clipboard'),
  'react-native/Libraries/Linking/Linking': same('system', 'linking', byDefault),
  'react-native/Libraries/AppState/AppState': same('system', 'appState', byDefault),
  'react-native/src/private/specs_DEPRECATED/modules/NativeDeviceInfo': same(
    'screen',
    'deviceInfo',
    byDefault,
  ),
  'react-native-permissions': same('system', 'permissions'),
  // Animations run in JavaScript, so where they end reaches the elements.
  'react-native/src/private/animated/NativeAnimatedHelper': (library) =>
    expect(library.default.shouldUseNativeDriver({ useNativeDriver: true })).toBe(false),
  'react-native-bootsplash': same('sdk', 'bootsplash'),
  'react-native-inappbrowser-reborn': same('sdk', 'inAppBrowser'),
  'react-native-fingerprint-scanner': same('sdk', 'fingerprint'),
  'react-native-credentials-manager': same('sdk', 'credentialsManager'),
  '@react-native-community/geolocation': same('sdk', 'geolocation'),
  'react-native-image-picker': same('sdk', 'imagePicker'),
  'react-native-camera-kit': same('views', 'cameraKit'),
  '@react-native-firebase/app': same('sdk', 'firebaseApp'),
  '@react-native-firebase/app-check': same('sdk', 'firebaseAppCheck'),
  '@react-native-firebase/remote-config': (library) => failsByName(library, 'setLogLevel'),
  'react-native/Libraries/BatchedBridge/NativeModules': (library) => {
    failsByName(library.default.GeetestModule, 'getSDKVersion');
    failsByName(library.default.NfcManager, 'transceive');
    failsByName(library.default.RNQrGenerator, 'generate');
    // React Native's own modules stay beside it.
    expect(library.default.UIManager).toBeDefined();
  },
  'react-native/Libraries/Components/View/View': (library) =>
    isComponent(library.default, 'measureInWindow', 'componentDidMount'),
  'react-native/Libraries/Text/Text': (library) =>
    isComponent(library.default, 'measureInWindow', 'componentDidMount'),
  'react-native/Libraries/Components/TextInput/TextInput': (library) =>
    isComponent(library.default, 'measureInWindow', 'focus', 'isFocused'),
  'react-native/Libraries/Components/ScrollView/ScrollView': (library) =>
    isComponent(library.default, 'measureInWindow', 'componentDidMount'),
  'react-native/Libraries/Modal/Modal': (library) =>
    isComponent(library.default, 'componentDidUpdate'),
  'react-native/Libraries/ReactNative/requireNativeComponent': (library) =>
    isComponent(library.default('RNSScreen'), 'move', 'tell'),
  'react-native-reanimated': (library) =>
    expect(library.useAnimatedStyle).not.toBe(
      jest.requireActual('react-native-reanimated').useAnimatedStyle,
    ),
  'react-native-linear-gradient': (library) => {
    draws('default', 'LinearGradient')(library);
    expect(library.LinearGradient).toBe(library.default);
  },
  '@react-native-community/blur': draws('BlurView', 'blur.BlurView'),
  'react-native-safe-area-context': (library) =>
    expect(library).toBe(jest.requireActual('react-native-safe-area-context/jest/mock').default),
  'react-native-fast-confetti': draws('Confetti', 'confetti.Confetti'),
  'react-native-skia': draws('Canvas', 'skia.Canvas'),
  'react-native-maps': draws('default', 'MapView'),
  'react-native-webview': draws('WebView', 'webview.WebView'),
  'victory-native': same('views', 'chart'),
  '@react-native-firebase/analytics': (library) => expect(library.getAnalytics()).toEqual({}),
  '@react-native-firebase/crashlytics': (library) => {
    library.recordError(library.getCrashlytics(), 'reported');
    expect(phone().reported).toEqual(['reported']);
  },
  'react-native-quick-crypto': (library) =>
    expect(library.default).toBe(jest.requireActual('node:crypto')),
  bip39: (library) => {
    const real = jest.requireActual('bip39');
    expect(library.generateMnemonic).not.toBe(real.generateMnemonic);
    expect(library.validateMnemonic).toBe(real.validateMnemonic);
  },
  'react-native/Libraries/Alert/Alert': same('system', 'alert', byDefault),
  'react-native/Libraries/Share/Share': same('system', 'share', byDefault),
  'react-native-share': same('system', 'shareLibrary'),
  'react-native/Libraries/PermissionsAndroid/PermissionsAndroid': same(
    'system',
    'permissionsAndroid',
    byDefault,
  ),
  'react-native-fs': (library) => {
    const files = stand('files').fileSystem;
    expect(library.default).toBe(files);
    for (const folder of ['Document', 'Caches', 'Temporary'])
      expect(library[`${folder}DirectoryPath`]).toBe(files[`${folder}DirectoryPath`]);
  },
};
/** Named only with the wallet library switched on (setup-wallet.test.ts). */
const WITH_THE_WALLET = ['@breeztech/breez-sdk-spark-react-native', 'react-native-config'];

beforeEach(outOfTheBox);

it('checks every library setup.ts names, and no other', () => {
  const setup = readFileSync(join(__dirname, 'setup.ts'), 'utf8');
  const named = [...setup.matchAll(/jest\.mock\(\s*'([^']+)'/g)].map((match) => match[1]);
  expect(named.sort()).toEqual([...Object.keys(LIBRARIES), ...WITH_THE_WALLET].sort());
});

it.each(Object.keys(LIBRARIES))('%s is the phone’s', (name) => {
  LIBRARIES[name](jest.requireMock(name));
});

it('leaves the wallet library alone unless the run names a build of it for this computer', () => {
  expect(process.env.STORY_BREEZ_NODE).toBeUndefined();
  // The app's own unit test stand-in, which connects to nothing.
  const wallet = jest.requireMock('@breeztech/breez-sdk-spark-react-native');
  expect(jest.isMockFunction(wallet.connect)).toBe(true);
  expect(jest.requireMock('react-native-config').default.BREEZ_API_KEY).toBe('test-api-key');
});

it('gives the app the phone’s network and timers, and the test the computer’s', () => {
  const { host } = stand('system');
  expect(host().fetch).not.toBe(fetch);
  expect(host().setTimeout).not.toBe(setTimeout);
});

it('leaves it to a story to say when React has settled', () => {
  expect((globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT).toBe(
    false,
  );
});

it('gives a library that brings a fetch of its own the phone’s, as its React Native build does', () => {
  // js-lnurl asks through cross-fetch, whose Node build would go round the sealed network.
  expect(jest.requireActual('cross-fetch').fetch).toBe(globalThis.fetch);
});
