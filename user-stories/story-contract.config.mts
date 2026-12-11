// Blink's story-contract config (tools/story-contract/docs/cli.md). The imported stories in
// this directory are written by `pnpm stories:import`: edit them in blinkbitcoin/blink-stories,
// never here. adapter/ (the step library), overrides/ and this file are Blink's own;
// reports/ and ../.maestro/stories are written by `pnpm stories:report` and `stories:compile`.
export default {
  source: {
    repo: 'blinkbitcoin/blink-stories',
    path: 'docs/user_stories',
    ref: 'main',
  },
  outputDir: '.',
  shotsLimitBytes: 30_000_000,
  contract: {
    platform: 'android',
    steps: 'adapter/steps',
    // Every quoted UI string a step looks for on screen must be one of the app's.
    strings: '../app/i18n/en/index.ts',
    // The screens a step reaches with navigateTo: generated from the app's source by
    // adapter/app-map/main.mts (make check-stories-app-map keeps it current).
    appMap: 'adapter/app-map.mts',
    overrides: 'overrides',
    reports: 'reports',
    flows: '../.maestro/stories',
    // accept formats the step modules it moves into adapter/steps with the app's formatter.
    format: ['pnpm', 'exec', 'biome', 'format', '--write'],
    // What upstream's no_shots.json reasons say a story needs (any case, substring).
    noShots: [
      { match: 'BREEZ_API_KEY', requires: 'credentials:breez' },
      { match: 'Android-only', requires: 'platform:android' },
      { match: 'NFC cannot be exercised', requires: 'physical-device:nfc' },
      { match: 'Biometrics cannot be enrolled', requires: 'physical-device:biometrics' },
      { match: 'no camera to scan with', requires: 'physical-device:camera' },
      { match: 'card data a phone wallet needs', requires: 'backend:card' },
      { match: 'Main instance only', requires: 'backend:main-instance' },
      { match: 'Staging instance only', requires: 'backend:staging-instance' },
      { match: 'btcmap.org', requires: 'backend:btcmap' },
    ],
  },
};
