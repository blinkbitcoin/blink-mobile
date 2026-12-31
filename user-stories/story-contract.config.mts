// Blink's story-contract config (tools/story-contract/docs/cli.md). The imported stories in
// this directory are written by `pnpm stories:import`: edit them in blinkbitcoin/blink-stories,
// never here. adapter/ (the step library), overrides/ and this file are Blink's own;
// reports/ and ../.maestro/stories are written by `pnpm stories:report` and `stories:compile`.

import builds from './jest-data/app/builds.json' with { type: 'json' };
import exclusive from './jest-data/app/exclusive.json' with { type: 'json' };
import hardware from './jest-data/app/hardware.json' with { type: 'json' };
import iphone from './jest-data/app/iphone.json' with { type: 'json' };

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
    // What the setup the story flows run on has: the E2E build is made with BREEZ_API_KEY
    // (docs/e2e-testing.md), so non-custodial variants run. A build without it fails them.
    available: [
      'credentials:breez',
      'backend:card',
      'backend:main-instance',
      'backend:staging-instance',
      'backend:btcmap',
    ],
    steps: 'adapter/steps',
    // Every quoted UI string a step looks for on screen must be one of the app's: its English
    // locale, and the few texts it draws untranslated, such as the PIN keypad's digits.
    strings: 'adapter/app-strings.mts',
    // The screens a step reaches with navigateTo: generated from the app's source by
    // adapter/app-map/main.mts (make check-stories-app-map keeps it current).
    appMap: 'adapter/app-map.mts',
    overrides: 'overrides',
    reports: 'reports',
    flows: '../.maestro/stories',
    // Fixtures (tools/story-contract/docs/fixtures.md): every flow runs the library's script,
    // which asks the fixture service (`pnpm stories:fixtures`) to seed the local backend with
    // adapter/fixtures; the account fixture's flow then logs the app in to what it made.
    fixtureScript: '../node_modules/@blinkbitcoin/story-contract/maestro/run-fixture.js',
    fixtures: 'adapter/fixtures/index.mts',
    // What each fixture makes and takes: what `pnpm stories:propose` tells the model and holds
    // its proposals to (tools/story-contract/docs/llm.md).
    fixtureCatalog: 'adapter/fixtures/catalog.mts',
    // Step patterns a reviewer declined from proposals, each with why: `pnpm stories:propose`
    // leaves them out. Take an entry out once the library can do what its reason asks.
    declinedPatterns: 'adapter/steps/declined.json',
    // `pnpm stories:emulator` (tools/story-contract/docs/cli.md): the ready flows on the device,
    // told the app and where the fixture service listens (pnpm stories:fixtures prints it).
    run: { env: { APP_ID: 'com.galoyapp' }, passEnv: ['STORY_FIXTURES_URL'] },
    // The short list, what a run of size `smoke` plays (.github/workflows/ci.yml): the screens
    // people use most, one story or two for each. Everything else is the full run's.
    smoke: [
      'logged-out/onboarding-015--valid-code',
      'logged-out/onboarding-074--valid-code',
      'logged-out/account-016--the-wallet-is-created',
      'custodial/home-003--loaded',
      'custodial/send-028--summary',
      'custodial/send-051--sent',
      'custodial/receive-002--paycode',
      'custodial/receive-005--set-an-amount',
      'custodial/receive-014--paid',
      'custodial/convert-007--successful-transfer',
      'custodial/card-008--the-dashboard-loads',
      'custodial/card-010--freezing',
      'custodial/transactions-001--settled-transactions-across-days',
      'custodial/transactions-010--a-sent-lightning-payment',
      'custodial/people-024--paying-the-contact',
      'custodial/map-005--opening-a-place',
      'custodial/earn-023--right-answer',
      'custodial/settings-001--a-custodial-level-1-account-sees-every-group',
      'custodial/settings-026--fixing-the-theme-to-dark',
      'custodial/security-003--setting-a-pin',
    ],
    // `pnpm stories:browser` (web/README.md): the ready flows in a browser, on the app's web build
    // that web/app.mts serves. The screen is the size of the Jest stories' phone.
    web: {
      url: `http://localhost:${process.env.WEB_PREVIEW_PORT ?? 8083}`,
      screen: { width: 390, height: 844, scale: 2, safeArea: { top: 47, bottom: 24 } },
      workers: 4,
      // Fixtures that take what there is one of: a name, from whichever account has it, and the
      // network, which a fault breaks for every story at once.
      exclusive: [
        { fixture: 'account', param: 'username', unless: { kind: 'non-custodial' } },
        { fixture: 'account', param: 'freeUsername' },
        { fixture: 'account', param: 'freeEmail' },
        { fixture: 'account', param: 'faults' },
        { fixture: 'network-fault', param: 'name' },
      ],
    },
    fixtureFlows: {
      account: 'adapter/fixtures/account.yaml',
      'dev-switch': 'adapter/fixtures/dev-switch.yaml',
    },
    // Each plan is a Jest test too, on story-contract's virtual phone (its docs/jest.md): what
    // Blink's stories need besides is in jest-data/app, each list with its reasons.
    jest: {
      stories: 'jest-data/stories',
      story: 'jest-data/app/story.ts',
      config: 'jest-data/jest.config.ts',
      exclusive,
      releaseBuild: builds.release,
      hardware: hardware.stories,
      iphone,
    },
    // accept formats the step modules it moves into adapter/steps with the app's formatter.
    format: ['pnpm', 'exec', 'biome', 'format', '--write'],
    // Every scenario runs in one or more kinds of account, each verified separately as its
    // own variant (tools/story-contract/docs/namespaces.md). Upstream says which: every story
    // carries @custodial, @non-custodial, @any or @logged-out above its Feature line, or on
    // each Scenario when they differ (blink-stories structure.md). A rule per tag reads it;
    // @any runs in both kinds of account. A scenario without one is invalid, with no flow,
    // until it is tagged upstream (required): the kind is the story's to say, never guessed.
    namespaces: {
      tag: 'account',
      values: {
        custodial:
          'A Blink-hosted (custodial) account: phone or email login, account levels 0 to 2 (a trial account is Level 0), a Blink username and Lightning address, transaction limits, two-factor authentication, API keys, the Blink card, and moving the account to non-custodial.',
        'non-custodial':
          'A self-custodial wallet on the device (Breez SDK, Spark): Incognito or Enhanced mode, a backup phrase or cloud backup, Stable Balance, emergency exit, and the wallet created or restored.',
        'logged-out':
          'No account on the device yet: the first launch, the logged-out Home, and onboarding up to creating, restoring or logging in to an account.',
      },
      // A non-custodial wallet needs the Breez SDK, so every non-custodial variant needs its
      // API key in the build (upstream's no_shots.json says the same for the stories it names).
      // The E2E build has it (contract.available below).
      requires: { 'non-custodial': ['credentials:breez'] },
      // Each variant starts in a fresh account of its kind: `account { kind: <namespace> }`,
      // the parameter the step library's account requests use too.
      fixture: { name: 'account', param: 'kind' },
      // The reviewed overlay would outrank the tags, so there is none: the file does not
      // exist, and a wrong tag is fixed upstream, not here.
      overrides: 'adapter/namespaces.overrides.json',
      required: true,
      rules: [
        { name: 'custodial tag', namespaces: ['custodial'], tag: /^@custodial$/ },
        { name: 'non-custodial tag', namespaces: ['non-custodial'], tag: /^@non-custodial$/ },
        { name: 'any tag', namespaces: ['custodial', 'non-custodial'], tag: /^@any$/ },
        { name: 'logged-out tag', namespaces: ['logged-out'], tag: /^@logged-out$/ },
      ],
    },
    // E2E coverage (tools/story-contract/docs/coverage.md): Metro started with
    // STORY_COVERAGE=1 instruments these files, the app sends its counters to
    // `pnpm stories:fixtures --coverage`, and `pnpm stories:coverage` reports what no story
    // reaches, beside Jest's coverage and knip's findings. The scope is Jest's own
    // (jest.config.ts, collectCoverageFrom), so the two compare file for file.
    coverage: {
      root: '..',
      include: ['app/**/*.{ts,tsx}'],
      exclude: [
        'app/graphql/generated.*',
        'app/graphql/generated-schema.ts',
        'app/i18n/i18n-*',
        'app/i18n/raw-i18n/**',
        'app/**/index.ts',
        'app/**/__mocks__/**',
        '**/*.d.ts',
        '**/types.ts',
        '**/*.types.ts',
        '**/*.props.ts',
        '**/*.spec.{ts,tsx}',
      ],
      storyScript: '../node_modules/@blinkbitcoin/story-contract/maestro/story-start.js',
      raw: '.cache/coverage',
      out: '../coverage-e2e',
      decisions: 'coverage-decisions.json',
      jest: '../coverage/coverage-final.json',
      knip: '.cache/knip.json',
    },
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
