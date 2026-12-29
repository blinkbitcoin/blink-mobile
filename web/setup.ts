// What the app needs in a page before it starts: its own native modules, Blink's LNURL server,
// and Skia's WebAssembly.
import { addNativeModules, playServer } from '@blinkbitcoin/story-contract/web-app/phone';
import { lnurlServer } from './lnurl.ts';

addNativeModules({ GeetestModule: { setUp: () => {}, tearDown: () => {} } });
playServer(lnurlServer);

export default async (): Promise<void> => {
  try {
    // oxlint-disable-next-line typescript/no-require-imports -- loaded when it is asked for: `import` would load it with this file
    const { LoadSkiaWeb } = require('react-native-skia/lib/module/web');
    await LoadSkiaWeb({ locateFile: (file: string) => `/skia/${file}` });
  } catch (error) {
    // biome-ignore lint/suspicious/noConsole: the console is where a run in a browser reports
    console.error('[web] skia did not load', error);
  }
};
