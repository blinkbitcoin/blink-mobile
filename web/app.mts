// The app in a browser, for its stories: this app's settings for story-contract's web build
// (`web-app`, docs/web-app.md there). `node web/app.mts build` bundles it, and `node web/app.mts
// serve` hands it out; serve.sh does both.
import path from 'node:path';
import { runWebApp, webApp } from '@blinkbitcoin/story-contract/web-app';
import metro from '../metro.config.ts';
import { priceHistory } from './price-history.mts';

const port = Number(process.env.WEB_PREVIEW_PORT);

const app = webApp({
  rootDir: path.dirname(import.meta.dirname),
  name: 'BlinkApp',
  metro: metro as Parameters<typeof webApp>[0]['metro'],
  index: 'index.tsx',
  setup: 'web/setup.ts',
  standIns: { '@breeztech/breez-sdk-spark-react-native': 'web/wallet.ts' },
  // The app's UI kit.
  toldAndroid: ['@rn-vui'],
  fonts: {
    folders: ['app/assets/fonts', 'node_modules/react-native-vector-icons/Fonts', 'web/fonts'],
    families: {
      'SourceSansPro-Regular': 'SourceSansPro-Regular.ttf',
      'SourceSansPro-Bold': 'SourceSansPro-Bold.ttf',
      'SourceSansPro-Italic': 'SourceSansPro-Italic.ttf',
      'SourceSansPro-BoldItalic': 'SourceSansPro-BoldItalic.ttf',
      'DMSans-Bold': 'DMSans-Bold.ttf',
      Ionicons: 'Ionicons.ttf',
      'Material Icons': 'MaterialIcons.ttf',
    },
    text: ['SourceSansPro-Regular', 'SourceSansPro-Bold'],
  },
  files: { '/skia/canvaskit.wasm': 'node_modules/canvaskit-wasm/bin/full/canvaskit.wasm' },
  page: {
    version: '2.2.328',
    build: '785',
    // The app looks for its backend one port above Metro's, and the page's server passes on what
    // the app asks.
    metroPort: port - 1,
    hosts: {
      // A debug build pays an address on staging at the local backend, at the port it has unless
      // told otherwise (app/utils/lnurl-fetch.ts).
      'http://10.0.2.2:8082': '',
      // The places of the map, played by the story proxy (user-stories/adapter/network/btcmap.mts).
      'https://cdn.static.btcmap.org/api/v4/places.json': '/btcmap/places.json',
      'https://api.btcmap.org/v4': '/btcmap/v4',
      // A debug build starts on Blink's staging servers. A story never reaches them: the local
      // backend, the same software, answers in their place.
      'https://api.staging.blink.sv': '',
      'wss://ws.staging.blink.sv/graphql': '/graphqlws',
    },
    // No keys: the wallet library is played (wallet.ts), which asks for any, and no country
    // service is reached.
    env: {
      BREEZ_API_KEY: 'none-the-wallet-is-played',
      SPARK_TOKEN_IDENTIFIER: '',
      IGNORE_LOGS: '',
      GEO_IPIFY_API_KEY: '',
      IPINFO_API_KEY: '',
      PROXYCHECK_API_KEY: '',
      IPAPI_API_KEY: '',
    },
    remoteConfig: { nonCustodialEnabled: 'true', feedbackEmailAddress: 'feedback@blinkbtc.com' },
  },
  // What the local backend's schema lacks of what the app asks for.
  absent: ['welcomeProfile', 'cardHolder'],
  answer: (body) => priceHistory(body, Date.now()),
  bundle: process.env.WEB_BUNDLE ?? 'web/.build/app.js',
});

const { env } = process;
await runWebApp(app, process.argv.slice(2), {
  env,
  say: (line) => process.stdout.write(`${line}\n`),
});
