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
    // Fixtures (tools/story-contract/docs/fixtures.md): every flow runs the library's script,
    // which asks the fixture service (`pnpm stories:fixtures`) to seed the local backend with
    // adapter/fixtures; the account fixture's flow then logs the app in to what it made.
    fixtureScript: '../tools/story-contract/maestro/run-fixture.js',
    fixtures: 'adapter/fixtures/index.mts',
    // `pnpm stories:run` (tools/story-contract/docs/cli.md): the ready flows on the device,
    // told the app and where the fixture service listens (pnpm stories:fixtures prints it).
    run: { env: { APP_ID: 'com.galoyapp' }, passEnv: ['STORY_FIXTURES_URL'] },
    fixtureFlows: {
      account: 'adapter/fixtures/account.yaml',
      'dev-switch': 'adapter/fixtures/dev-switch.yaml',
    },
    // accept formats the step modules it moves into adapter/steps with the app's formatter.
    format: ['pnpm', 'exec', 'biome', 'format', '--write'],
    // Every scenario runs in one or more kinds of account, each verified separately as its
    // own variant (tools/story-contract/docs/namespaces.md): the reviewed overlay says which,
    // else the first rule that matches, else it is unclassified. There is no "any": behaviour
    // custodial and non-custodial accounts share is listed in both, and checked in both.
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
      requires: { 'non-custodial': ['credentials:breez'] },
      // Each variant starts in a fresh account of its kind: `account { kind: <namespace> }`,
      // the parameter the step library's account requests use too.
      fixture: { name: 'account', param: 'kind' },
      overrides: 'adapter/namespaces.overrides.json',
      // First match wins: the narrow Given steps first, then the Feature line's persona,
      // then whole areas or groups that only one kind of account has.
      rules: [
        {
          // The account a scenario is in, not the feature flag ("non-custodial accounts
          // are off"), a wallet it has not got ("no non-custodial wallet") or one it is
          // only now creating or restoring.
          name: 'non-custodial Given',
          namespaces: ['non-custodial'],
          given:
            /(?<!\bno |restore a |chose a )(non|self)-custodial (account|wallet|user|session|dollar balance|fee quote|send|deposit)\b|\baccount is non-custodial\b|\b(incognito|enhanced) mode\b|\bbackup phrase\b|\bstable balance is (on|off)\b/i,
        },
        {
          name: 'logged-out Given',
          namespaces: ['logged-out'],
          given:
            /\bnot (logged|signed) in\b|\bbut logged out\b|\bfresh install\b|\brestore a non-custodial wallet\b|\bchose a non-custodial account\b|\bin create mode\b|\ballows (existing )?custodial accounts\b/i,
        },
        {
          name: 'custodial Given',
          namespaces: ['custodial'],
          given:
            /(?<!non-|self-)custodial (account|user|profile|session|fee quote|on-chain send)|\blevel[- ](0|1|2|zero|one|two)\b|\btrial account\b|\blogged in(to)?\b/i,
        },
        // A persona says who the user is; a story about restoring starts before the
        // account is on the device, so it is left to the reviewed overlay.
        {
          name: 'non-custodial persona',
          namespaces: ['non-custodial'],
          feature: /^As a non-custodial user(?! restoring)\b(?!.*\brestore)/i,
        },
        {
          name: 'custodial persona',
          namespaces: ['custodial'],
          feature:
            /^As an? (custodial|trial|level[- ](zero|0|1|2|one|two)|new level 1|high-level|migrating) user\b(?!.*\brestore)|^As an? (new |privacy-minded )?cardholder\b|^As a user who must migrate\b/i,
        },
        {
          name: 'logged-out persona',
          namespaces: ['logged-out'],
          feature:
            /^As an? (visitor|signed-out user|logged-out user|user without a wallet|user browsing without a wallet)\b/i,
        },
        // The Blink card is only for custodial accounts.
        { name: 'card area', namespaces: ['custodial'], area: 'card' },
      ],
    },
    // Every story sets its scene in a Background, and the kind of account in a Given of it
    // that a namespace rule recognises; a story that does not is invalid, with no flow, until
    // it is fixed upstream (tools/story-contract/docs/cli.md).
    // `pnpm stories:backgrounds` drafts the Background a story lacks with its namespace's
    // Given below, for upstream (tools/story-contract/docs/cli.md); each is the step library's.
    background: {
      required: true,
      setsNamespace: true,
      givens: {
        custodial: 'I am logged in to a custodial account',
        'non-custodial': 'my active account is non-custodial',
        'logged-out': 'I am not logged in',
      },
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
      storyScript: '../tools/story-contract/maestro/story-start.js',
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
