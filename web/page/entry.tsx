// Starts the real app in the page: the page's own rules and Node's globals first, then Skia's
// WebAssembly, then the app's index.
// biome-ignore-all lint/suspicious/noConsole: the console is where a run in a browser reports
import './touch.ts';
import './rules.ts';
import '../phone/globals.ts';
import '../phone/outside.ts';
import { AppRegistry, StyleSheet } from 'react-native-web';

// One device pixel, as on Android, before the app makes its styles; the browser's version says 1.
StyleSheet.hairlineWidth = 1 / devicePixelRatio;

// Asked for in this order, which `import` would not keep.
/* oxlint-disable typescript/no-require-imports */
const start = async () => {
  try {
    const { LoadSkiaWeb } = require('react-native-skia/lib/module/web');
    await LoadSkiaWeb({ locateFile: (file: string) => `/skia/${file}` });
  } catch (error) {
    console.error('[web] skia did not load', error);
  }
  require('../../index');
  AppRegistry.runApplication('BlinkApp', { rootTag: document.getElementById('root') });
};
start().catch((error) => console.error('[web] start failed', error));
