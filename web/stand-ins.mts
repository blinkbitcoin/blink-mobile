// Which file stands in for a module when the app is bundled for a browser: react-native becomes
// react-native-web and each native library its stand-in. Nothing in the app is edited.
import path from 'node:path';

const here = import.meta.dirname;
const root = path.dirname(here);
const phone = (name: string) => path.join(here, 'phone', name);
const drawn = (name: string) => path.join(here, 'drawn', name);
const page = (name: string) => path.join(here, 'page', name);

/**
 * Who is told it runs on Android: the app and its UI kit, so that a story sees the Android
 * app. Every other library is told the truth, because some choose their browser code by it.
 */
const TOLD_ANDROID = [
  `${root}/app/`,
  `${root}/index.tsx`,
  '/node_modules/@rn-vui/',
  '/node_modules/react-native-modal/',
  // Told "web", it leaves out what its reading of the page on show depends on, and takes the
  // first page for the one on show for ever.
  '/node_modules/react-native-reanimated-carousel/',
];

const STAND_INS: Readonly<Record<string, string>> = {
  '@react-native-async-storage/async-storage': phone('async-storage.ts'),
  'react-native-keychain': phone('keychain.ts'),
  'react-native-secure-key-store': phone('secure-key-store.ts'),
  '@react-native-clipboard/clipboard': phone('clipboard.ts'),
  'react-native-permissions': phone('permissions.ts'),
  'react-native-config': phone('config.ts'),
  'react-native-device-info': phone('device-info.ts'),
  'react-native-localize': phone('localize.ts'),
  'react-native-quick-crypto': phone('quick-crypto.ts'),
  'react-native-fs': phone('fs.ts'),
  'react-native-share': phone('share.ts'),
  'react-native-inappbrowser-reborn': phone('in-app-browser.ts'),
  'react-native-bootsplash': phone('bootsplash.ts'),
  'react-native-fingerprint-scanner': phone('fingerprint.ts'),
  'react-native-credentials-manager': phone('credentials.ts'),
  'react-native-nfc-manager': phone('nfc.ts'),
  'react-native-screenguard': phone('screenguard.ts'),
  'react-native-haptic-feedback': phone('haptics.ts'),
  'react-native-image-picker': phone('image-picker.ts'),
  'react-native-cloud-storage': phone('cloud-storage.ts'),
  'react-native-text-size-latest': phone('text-size.ts'),
  'react-native-securerandom': phone('securerandom.ts'),
  'rn-qr-generator': phone('qr-generator.ts'),
  '@react-native-community/geolocation': phone('geolocation.ts'),
  '@react-native-google-signin/google-signin': phone('google-signin.ts'),
  '@react-native-firebase/app': phone('firebase-app.ts'),
  '@react-native-firebase/app-check': phone('firebase-app-check.ts'),
  '@react-native-firebase/analytics': phone('firebase-analytics.js'),
  '@react-native-firebase/crashlytics': phone('firebase-analytics.js'),
  '@react-native-firebase/messaging': phone('firebase-messaging.ts'),
  '@react-native-firebase/remote-config': phone('firebase-remote-config.ts'),
  '@breeztech/breez-sdk-spark-react-native': phone('wallet.ts'),
  'node-libs-react-native/globals': phone('globals.ts'),
  'react-native-url-polyfill/auto': phone('nothing.js'),
  'react-native-reanimated-carousel': drawn('carousel.tsx'),
  'react-native-view-shot': drawn('view-shot.tsx'),
  'react-native-camera-kit': drawn('camera.tsx'),
  'react-native-maps': drawn('map.tsx'),
  'react-native-webview': drawn('webview.tsx'),
  'react-native-linear-gradient': drawn('linear-gradient.tsx'),
  '@react-native-community/blur': drawn('blur.tsx'),
};

/** Node's own modules a library asks for where it finds itself in Node, which a page is not. */
const NODE = new Set(['fs', 'path', 'net', 'tls', 'module', 'worker_threads']);

/** React Navigation's Back, links and title as it does them on a phone, not in a browser. */
const AS_ON_A_PHONE = /^\.\/(useBackButton|useLinking|useDocumentTitle)\.js$/;

/** What a deep import of React Native stands for in a browser. */
const deep = (name: string): string | null => {
  if (/codegenNativeComponent|requireNativeComponent/.test(name))
    return phone('native-component.tsx');
  if (/AssetRegistry|asset-registry/i.test(name)) return null;
  return phone('nothing.js');
};

/** The file that stands in for a module, or null to look for it as usual. */
export const standInFor = (name: string, from: string): string | null => {
  if (name in STAND_INS && !from.startsWith(`${here}/`)) return STAND_INS[name] as string;
  if (NODE.has(name)) return phone('nothing.js');
  // Its built files are the work of an older worklets plugin, whose closures the animation
  // library does not read in a browser; its source is compiled by the app's plugin.
  if (name === 'react-native-reanimated-carousel')
    return path.join(root, 'node_modules/react-native-reanimated-carousel/src/index.tsx');
  // The browser's stack draws its own header, 64 high; Android's toolbar is 56.
  if (name.endsWith('/getDefaultHeaderHeight.js')) return drawn('header-height.ts');
  if (/^\.\.?\/views\/NativeStackView(\.js)?$/.test(name)) return drawn('native-stack.tsx');
  if (name === './createReactDOMStyle.js') return drawn('style.ts');
  const [, hook] = AS_ON_A_PHONE.exec(name.endsWith('.js') ? name : `${name}.js`) ?? [];
  if (hook !== undefined && from.includes('/@react-navigation/native/lib/module/'))
    return path.join(path.dirname(from), `${hook}.native.js`);
  if (name === 'react-native') {
    const android = TOLD_ANDROID.some((part) => from.includes(part));
    return page(android ? 'react-native.app.ts' : 'react-native.ts');
  }
  return name.startsWith('react-native/') && name !== 'react-native/package.json'
    ? deep(name)
    : null;
};
