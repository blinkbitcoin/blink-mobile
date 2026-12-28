// Puts the virtual phone behind every native library the app loads. Registered once per
// test file; each factory runs again on every app start, and reads the same phone.
import { installNetwork, installRejections, installTimers } from './system';

installNetwork();
installTimers();
// A promise the app leaves rejected is the phone's to report, while this file's stories run.
afterAll(installRejections());

// A story waits for the app as a person does; its own limit is far above any one wait.
jest.setTimeout(Number(process.env.STORY_TEST_TIMEOUT_MS ?? 240000));

// A story waits for the app as a person does, by looking again; nothing is wrapped in act.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = false;

// The app's storage, keychain, links and state: the stateful core.
jest.mock(
  '@react-native-async-storage/async-storage',
  () => jest.requireActual('./storage').asyncStorage,
);
jest.mock('react-native-keychain', () => jest.requireActual('./storage').keychain);
jest.mock('react-native-secure-key-store', () => jest.requireActual('./storage').secureKeyStore);
jest.mock('@react-native-clipboard/clipboard', () => jest.requireActual('./storage').clipboard);
jest.mock('react-native/Libraries/Linking/Linking', () => ({
  __esModule: true,
  default: jest.requireActual('./system').linking,
}));
jest.mock('react-native/Libraries/AppState/AppState', () => ({
  __esModule: true,
  default: jest.requireActual('./system').appState,
}));
// The size of the screen, which React Native asks the phone for once, as the app starts.
jest.mock('react-native/src/private/specs_DEPRECATED/modules/NativeDeviceInfo', () => ({
  __esModule: true,
  default: jest.requireActual('./screen').deviceInfo,
}));
jest.mock('react-native-permissions', () => jest.requireActual('./system').permissions);

// An animation the phone runs in native code moves the view and never tells the element
// tree, which would keep what faded in transparent for ever. Here every animation runs in
// JavaScript, React Native's own other driver: the same values over the same time, where a
// story can see what has faded or slid away.
jest.mock('react-native/src/private/animated/NativeAnimatedHelper', () => {
  const helper = jest.requireActual('react-native/src/private/animated/NativeAnimatedHelper');
  helper.default.shouldUseNativeDriver = () => false;
  return helper;
});

// Phone features and vendor libraries.
jest.mock('react-native-bootsplash', () => jest.requireActual('./sdk').bootsplash);
jest.mock('react-native-inappbrowser-reborn', () => jest.requireActual('./sdk').inAppBrowser);
jest.mock('react-native-fingerprint-scanner', () => jest.requireActual('./sdk').fingerprint);
jest.mock('react-native-credentials-manager', () => jest.requireActual('./sdk').credentialsManager);
jest.mock('react-native-nfc-manager', () => jest.requireActual('./sdk').nfcManager);
jest.mock('@react-native-community/geolocation', () => jest.requireActual('./sdk').geolocation);
jest.mock('react-native-image-picker', () => jest.requireActual('./sdk').imagePicker);
jest.mock('react-native-camera-kit', () => jest.requireActual('./sdk').cameraKit);
jest.mock('@react-native-firebase/app', () => jest.requireActual('./sdk').firebaseApp);
jest.mock('@react-native-firebase/app-check', () => jest.requireActual('./sdk').firebaseAppCheck);
jest.mock('@react-native-firebase/remote-config', () =>
  jest.requireActual('./remote-config').remoteConfig(),
);

// Native modules a library reaches by name (NativeModules.X), beside React Native's own.
jest.mock('react-native/Libraries/BatchedBridge/NativeModules', () => {
  const modules = jest.requireActual('@react-native/jest-preset/jest/mocks/NativeModules');
  Object.assign(modules.default, jest.requireActual('./sdk').nativeModules());
  return modules;
});

// What the phone's own views do that React Native's Jest stand-ins leave out: a view is laid
// out and can be measured, a text field takes the keyboard and gives it up, and a modal's
// window says when it is up.
jest.mock('react-native/Libraries/Components/View/View', () => ({
  __esModule: true,
  default: jest.requireActual('./views').laidOut('@react-native/jest-preset/jest/mocks/View'),
}));
jest.mock('react-native/Libraries/Text/Text', () => ({
  __esModule: true,
  default: jest.requireActual('./views').laidOut('@react-native/jest-preset/jest/mocks/Text'),
}));
jest.mock('react-native/Libraries/Components/TextInput/TextInput', () => ({
  __esModule: true,
  default: jest.requireActual('./views').textField(),
}));
jest.mock('react-native/Libraries/Components/ScrollView/ScrollView', () => ({
  __esModule: true,
  default: jest.requireActual('./views').laidOut('@react-native/jest-preset/jest/mocks/ScrollView'),
}));
jest.mock('react-native/Libraries/Modal/Modal', () => ({
  __esModule: true,
  default: jest.requireActual('./views').modal(),
}));

// A stack of screens is a native view that shows its last screen and tells each screen when
// it has come into view or left it.
jest.mock('react-native/Libraries/ReactNative/requireNativeComponent', () => ({
  __esModule: true,
  default: jest.requireActual('./screens').requireNativeComponent(),
}));

// An animated style moves every view it is on, as on a phone.
jest.mock('react-native-reanimated', () => jest.requireActual('./views').animations());

// Libraries that only draw.
// The gradient is the library's default export and its named one, and the app imports either.
jest.mock('react-native-linear-gradient', () => {
  const LinearGradient = jest.requireActual('./views').plainView('LinearGradient');
  return { __esModule: true, default: LinearGradient, LinearGradient };
});
jest.mock('@react-native-community/blur', () =>
  jest.requireActual('./views').everyExportAView('blur'),
);
jest.mock(
  'react-native-safe-area-context',
  () => jest.requireActual('react-native-safe-area-context/jest/mock').default,
);
jest.mock('react-native-fast-confetti', () =>
  jest.requireActual('./views').everyExportAView('confetti'),
);
jest.mock('react-native-skia', () => jest.requireActual('./views').everyExportAView('skia'));
jest.mock('react-native-maps', () => jest.requireActual('./views').maps());
jest.mock('react-native-webview', () => jest.requireActual('./views').everyExportAView('webview'));
jest.mock('victory-native', () => jest.requireActual('./views').chart);
jest.mock('@react-native-firebase/analytics', () =>
  jest.requireActual('./sdk').sink('getAnalytics'),
);
jest.mock('@react-native-firebase/crashlytics', () => jest.requireActual('./sdk').crashReporting());
jest.mock('react-native-quick-crypto', () => jest.requireActual('./sdk').quickCrypto());
jest.mock('bip39', () => jest.requireActual('./sdk').bip39());
jest.mock('react-native/Libraries/Alert/Alert', () => ({
  __esModule: true,
  default: jest.requireActual('./system').alert,
}));

jest.mock('react-native/Libraries/Share/Share', () => ({
  __esModule: true,
  default: jest.requireActual('./system').share,
}));
jest.mock('react-native-share', () => jest.requireActual('./system').shareLibrary);
jest.mock('react-native/Libraries/PermissionsAndroid/PermissionsAndroid', () => ({
  __esModule: true,
  default: jest.requireActual('./system').permissionsAndroid,
}));
jest.mock('react-native-fs', () => {
  const files = jest.requireActual('./files').fileSystem;
  return {
    __esModule: true,
    default: files,
    DocumentDirectoryPath: files.DocumentDirectoryPath,
    CachesDirectoryPath: files.CachesDirectoryPath,
    TemporaryDirectoryPath: files.TemporaryDirectoryPath,
  };
});

// The real Breez library, in its build for a computer, when a run is given one
// (STORY_BREEZ_NODE: the path of its entry file) and the key it connects with. Without them
// the app's own stand-in stays, which answers nothing: enough for a custodial story.
if (process.env.STORY_BREEZ_NODE) {
  jest.mock('@breeztech/breez-sdk-spark-react-native', () =>
    jest.requireActual('./wallet').wallet(process.env.STORY_BREEZ_NODE),
  );
  jest.mock('react-native-config', () => {
    const settings = { ...jest.requireActual('../../../__mocks__/react-native-config').default };
    settings.BREEZ_API_KEY = process.env.BREEZ_API_KEY;
    return { __esModule: true, ...settings, default: settings };
  });
}
