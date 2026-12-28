// Phone features and vendor libraries with behaviour of their own. Each answers as an
// emulator out of the box does (no fingerprint enrolled, no NFC, the user picks no photo)
// until a test gives the phone more.
import { captchaModule } from './captcha';
import { nfcModule } from './nfc';
import { phone, type SystemDialog, strict, whereabouts } from './phone';

export const bootsplash = strict('react-native-bootsplash', {
  __esModule: true,
  hide: async () => {},
  isVisible: async () => false,
});

/** The app comes to the front or leaves it, as the system tells its listeners. */
const appGoes = (state: 'active' | 'background'): void => {
  phone().running.appState = state;
  for (const listener of [...phone().running.appStateListeners]) listener(state);
};

type BrowserAnswer = { type: 'cancel' | 'dismiss'; message?: string };
type BrowserOptions = { dismissButtonStyle?: 'done' | 'close' | 'cancel' };
/** What Safari's view calls its way out, by the style the app asked for. */
const WAY_OUT = { done: 'Done', close: 'Close', cancel: 'Cancel' } as const;

/**
 * The in-app browser: the phone's browser in a window of its own over the app, a Chrome
 * custom tab on Android and a Safari view on an iPhone. While it is up it is all a story
 * sees. The virtual phone reaches no outside page, so the window reads the page's address and
 * its way out (Chrome's "Close tab", Safari's "Close", "Done" or "Cancel"), and nothing of
 * the page. It stays until a person closes it (Back, or its button), which answers `cancel`,
 * or the app closes it, which answers `dismiss`.
 *
 * As the library does on each phone (its RNInAppBrowser.java and RNInAppBrowser.m): the tab
 * is another activity, so on Android the app is in the background while it is up, and a
 * Safari view is part of the app, which stays active. A second `open` while one is up is
 * refused on an iPhone; on Android it answers the first `cancel`, opens nothing and is never
 * answered itself.
 */
const browser = (() => {
  type Open = {
    window: SystemDialog;
    answer: (result: BrowserAnswer) => void;
    run: unknown;
  };
  let open: Open | null = null;
  /** The browser this app's process opened and nobody closed yet. */
  const up = (): Open | null => (open?.run === phone().running ? open : null);
  /** The window goes, whoever opened it is told how it went, and the app is in front again. */
  const closed = (result: BrowserAnswer): void => {
    const was = up();
    open = null;
    if (!was) return;
    // A person's Back or tap has taken the window away already; the app's own close has not.
    const { dialogs } = phone().running;
    if (dialogs.includes(was.window)) dialogs.splice(dialogs.indexOf(was.window), 1);
    was.answer(result);
    if (phone().platform === 'android') appGoes('active');
  };
  return strict('react-native-inappbrowser-reborn', {
    isAvailable: async () => true,
    open: (url: string, options?: BrowserOptions) =>
      new Promise<BrowserAnswer>((resolve, reject) => {
        const android = phone().platform === 'android';
        const before = up();
        if (before && android) {
          before.answer({ type: 'cancel' });
          return;
        }
        if (before) {
          reject(
            Object.assign(new Error('Another InAppBrowser is already being presented.'), {
              code: 'InAppBrowser',
            }),
          );
          return;
        }
        phone().opened.push(url);
        const byPerson: BrowserAnswer = android
          ? { type: 'cancel', message: 'chrome tabs activity closed' }
          : { type: 'cancel' };
        // With no options given the library asks Safari for "Close"; Safari's own word is "Done".
        const wayOut = android
          ? 'Close tab'
          : WAY_OUT[options ? (options.dismissButtonStyle ?? 'done') : 'close'];
        const window: SystemDialog = {
          title: '',
          message: url,
          buttons: [{ text: wayOut, onPress: () => closed(byPerson) }],
          cancelable: true,
          onDismiss: () => closed(byPerson),
        };
        open = { window, answer: resolve, run: phone().running };
        phone().running.dialogs.push(window);
        if (android) appGoes('background');
      }),
    close: () => closed({ type: 'dismiss' }),
  });
})();
export const inAppBrowser = { __esModule: true, default: browser, InAppBrowser: browser };

/**
 * The fingerprint or face reader, as react-native-fingerprint-scanner tells the app of it, its
 * errors made by the library's own code (createError.js). The prompt is the phone's own window
 * over the app: Android's reads what the app says it is for, and so does an iPhone's for a
 * finger; for a face an iPhone says nothing of it.
 */
export const fingerprint = (() => {
  type Prompt = { window: SystemDialog; fail: (name: string) => void };
  let open: Prompt | null = null;
  const android = () => phone().platform === 'android';
  const failure = (name: string): Error =>
    jest.requireActual('react-native-fingerprint-scanner/src/createError').default(name);
  const ready = (): void => {
    const { sensor, enrolled } = phone().biometrics;
    if (!sensor)
      throw failure(
        android() ? 'FingerprintScannerNotSupported' : 'FingerprintScannerNotAvailable',
      );
    if (!enrolled) throw failure('FingerprintScannerNotEnrolled');
  };
  const appleName = () => (phone().biometrics.sensor === 'face' ? 'Face ID' : 'Touch ID');
  const words = (purpose: string): { title: string; message: string } => {
    if (android()) return { title: purpose, message: '' };
    return { title: appleName(), message: appleName() === 'Face ID' ? '' : purpose };
  };
  return {
    __esModule: true,
    default: strict('react-native-fingerprint-scanner', {
      isSensorAvailable: async () => {
        ready();
        return android() ? 'Biometrics' : appleName();
      },
      authenticate: async ({ description = '' }: { description?: string }) => {
        ready();
        if (phone().biometrics.atPrompts.shift() !== 'leave') return true;
        return new Promise<boolean>((_confirmed, reject) => {
          const fail = (name: string): void => {
            open = null;
            reject(failure(name));
          };
          const window: SystemDialog = {
            ...words(description),
            buttons: [{ text: 'Cancel', onPress: () => fail('UserCancel') }],
            // Android's closes by Back and by a tap beside it; an iPhone's by its button alone.
            cancelable: android(),
            onDismiss: () => fail('UserFallback'),
          };
          open = { window, fail };
          phone().running.dialogs.push(window);
        });
      },
      // Android takes an open prompt away; the library has nothing to release on an iPhone.
      release: () => {
        if (!open || !android()) return;
        const { dialogs } = phone().running;
        dialogs.splice(dialogs.indexOf(open.window), 1);
        open.fail('SystemCancel');
      },
    }),
  };
})();

const rejection = (code: string, message: string) => Object.assign(new Error(message), { code });

// Android's Credential Manager, which hands a password to the user's password manager
// (phone().passwordManager). An emulator out of the box has none, so a save finds nowhere to
// go; with one, the save lands there and a later read gets it back, the newest first, where a
// phone would show a sheet to pick from. An iPhone has no such sheet at all, which the library
// itself says before it asks the phone. What a read with nothing saved is rejected with is the
// library's own (reject("ERROR", the exception's message)); unproven here against a device.
export const credentialsManager = strict('react-native-credentials-manager', {
  __esModule: true,
  signUpWithPassword: async ({ username, password }: { username: string; password: string }) => {
    if (phone().platform === 'ios')
      throw new Error(
        'Manual password storage is not supported on iOS. Use AutoFill passwords through signIn method instead.',
      );
    const manager = phone().passwordManager;
    if (!manager.present) throw rejection('NO_CREATE_OPTION', 'No create options available.');
    manager.saved.push({ username, password });
    return { type: 'password', username, password };
  },
  signIn: async () => {
    const newest = phone().passwordManager.saved.at(-1);
    if (!newest) throw rejection('ERROR', 'No credentials available');
    return { type: 'password', ...newest };
  },
});

type Position = { coords: { latitude: number; longitude: number } };
// An emulator always has a position to give: the one it was sent, or the one it starts with.
const position = (success: (at: Position) => void) => success({ coords: whereabouts() });
export const geolocation = {
  __esModule: true,
  default: strict('geolocation', {
    setRNConfiguration: () => {},
    requestAuthorization: (granted?: () => void) => granted?.(),
    getCurrentPosition: position,
    watchPosition: (success: (at: Position) => void) => {
      position(success);
      return 1;
    },
    clearWatch: () => {},
    stopObserving: () => {},
  }),
};

/** Where the photo a person picks is, for as long as they pick one (phone().photo). */
const PHOTO = 'file:///virtual-phone/photo.jpg';
export const imagePicker = strict('react-native-image-picker', {
  __esModule: true,
  launchImageLibrary: async () =>
    phone().photo ? { assets: [{ uri: PHOTO }] } : { didCancel: true },
});

/**
 * The reader of codes in a photo: the native module rn-qr-generator speaks to, answering as
 * its RNQrGeneratorModule.java and RNQrGenerator.mm do. Android gives every code and no type
 * when there is none; an iPhone gives the first, and calls none a QR code too.
 */
const photoCodes = () =>
  strict('RNQrGenerator', {
    detect: (
      { uri }: { uri: string },
      failed: (error: unknown) => void,
      found: (codes: { values: string[]; type: string }) => void,
    ) => {
      const android = phone().platform === 'android';
      const codes = uri === PHOTO ? phone().photo?.codes : undefined;
      if (!codes)
        failed(android ? 'IMAGE_NOT_FOUND' : { message: 'QRCode uri or base64 are missing' });
      else if (android) found({ values: codes, type: codes.length > 0 ? 'QRCode' : '' });
      else found({ values: codes.slice(0, 1), type: 'QRCode' });
    },
  });

export const firebaseApp = { __esModule: true, getApp: () => ({ name: '[DEFAULT]' }) };

// App Check proves to the backend that a real build is asking. The local backend asks for none.
// A debug build shows Firebase its debug token and is given an App Check token on any device.
// A release build has the phone itself vouch for it, which an emulator cannot (`attested`):
// Firebase then gives no token, and the library's `getToken` fails with its token error (the
// library's code and Firebase's reason; the wording around them differs by phone).
export const firebaseAppCheck = strict('@react-native-firebase/app-check', {
  __esModule: true,
  ReactNativeFirebaseAppCheckProvider: class {
    configure() {}
  },
  initializeAppCheck: async () => ({}),
  getToken: async () => {
    if (phone().build === 'release' && !phone().attested)
      throw rejection('appCheck/token-error', '[appCheck/token-error] App attestation failed.');
    return { token: 'virtual-phone-app-check' };
  },
});

/**
 * Analytics and crash reporting only take what the app sends, so a sink that accepts every
 * call is the whole of their behaviour as the app can see it.
 */
export const sink = (getter: string) =>
  new Proxy({ __esModule: true } as Record<string, unknown>, {
    get: (target, name) => {
      if (typeof name !== 'string' || name === 'then') return undefined;
      if (name in target) return target[name];
      return name === getter || name === 'default' ? () => ({}) : () => undefined;
    },
  });

/**
 * bip39 is plain JavaScript and runs as it is; only which phrase a new wallet gets is the
 * phone's to say (`walletPhrase`): the library's own, unless the run keeps its wallets.
 */
export const bip39 = () => {
  const real = jest.requireActual('bip39');
  const { walletPhrase } = jest.requireActual('./phone');
  return {
    ...real,
    generateMnemonic: (...asked: unknown[]) => walletPhrase(() => real.generateMnemonic(...asked)),
  };
};

/**
 * react-native-quick-crypto is Node's crypto, rebuilt for a phone. Under Jest the original
 * is right here, so the fake is the real thing: real keys, real signatures, real randomness.
 */
export const quickCrypto = () => {
  const node = jest.requireActual('node:crypto');
  return { __esModule: true, ...node, default: node, Buffer };
};

/** Where in the app an error came from: its first lines that are the app's own. */
const origin = (error: unknown): string => {
  if (!(error instanceof Error)) return String(error);
  const frames = (error.stack ?? '').split('\n').filter((line) => /\/app\//.test(line));
  return [`${error.name}: ${error.message}`, ...frames.slice(0, 3).map((line) => line.trim())].join(
    ' ',
  );
};

/** Crash reporting takes what the app sends; the phone keeps the errors, for a failure's message. */
export const crashReporting = () => {
  const reports = sink('getCrashlytics');
  reports.recordError = (_instance: unknown, error: unknown) =>
    void phone().reported.push(origin(error));
  return reports;
};

/**
 * Native modules a library reaches by name: GeeTest's captcha, the NFC reader and the reader
 * of codes in a photo, so that the libraries which speak to them run as they are.
 */
export const nativeModules = () => ({
  GeetestModule: captchaModule(),
  NfcManager: nfcModule(),
  RNQrGenerator: photoCodes(),
});
