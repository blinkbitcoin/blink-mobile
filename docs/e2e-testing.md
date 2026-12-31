# E2E Testing

End-to-end tests are [Maestro](https://maestro.mobile.dev) flows in `.maestro/`, run by
[blinkbitcoin/shared-workflows](https://github.com/blinkbitcoin/shared-workflows)' `test-e2e.yml`
(the `E2E` job in `.github/workflows/ci.yml`). The launch, the suite run, the retry and the
forensics are the shared tooling's (`node_modules/@blinkbitcoin/app-tooling/e2e/`); this
repository holds only the flows.

## What runs

- **Platform:** Android, on every PR and push to `main` that changes app code (a test-only or
  docs-only change skips it). iOS stays off: the simulator build is x86_64 only, because
  GT3Captcha (Geetest v3) ships no arm64 simulator slice.
- **Build:** the debug build (`app-debug.apk`; ABI splits are off for debug builds), loading
  its bundle from Metro.
- **Backend:** staging for the logged-out flows, and the local backend
  ([Local backend](./local-backend.md)) for the logged-in ones: the job's setup hook
  (`dev/bin/e2e-setup.sh`) starts it before the suite, and the teardown hook keeps its logs
  with the forensics and, on a machine that is kept, stops it. A debug build starts a fresh install on staging
  (`defaultBlinkInstanceId` in `app/store/persistent-state/state-migrations.ts`), so E2E never
  sends traffic to production. App Check answers 403 on an emulator, as it does in development.
- **Flows** (`.maestro/flows/`, in the order `.maestro/config.yaml` pins):
  - `00-launch`: cold start through the boot splash to the get-started screen.
  - `phone-login-country`: phone login as far as the country picker: open it, search, pick a
    country. Nothing is submitted.
  - `local-phone-login`: switches the app to the local backend on the developer screen (three
    taps on the logo), then logs in with a phone number and lands on the home screen.

The flows generated from the user stories live in `.maestro/stories/`: `pnpm stories:compile`
writes them, and they are separate from this smoke suite (`@blinkbitcoin/story-contract`).
Their steps reach a screen through the app map, `user-stories/adapter/app-map.json`, which
`pnpm stories:app-map` generates from `app/navigation/` and the English strings, with the
hand-written `app-map.overrides.json` on top; `make ci` fails when it is stale, so a change to
the navigators, a screen's title or a control's label means running it again.

Each story flow starts in a fresh account made for it on the local backend, which its
account flow logs the app in to by starting it with the account's session token in a link,
`blink://dev-login?token=…&scenario=…` (`app/config/start-login.ts`; `@blinkbitcoin/story-contract`
fixtures). Only a debug build reads that link, only when it starts, and always for the Local
instance; without a token the app starts logged out. A story that needs a developer switch (a
dev scenario, a feature flag, an outage) sets it the same way in the running app:
`blink://dev-switch?scenario=card:active` (`app/config/dev-switch-link.ts`). With `make backend-up` and Metro
running, `pnpm stories:fixtures` serves the fixtures that make those accounts
(`user-stories/adapter/fixtures`) and prints its URL. `pnpm stories:emulator` with
`STORY_FIXTURES_URL=<url>` then runs every ready story flow on the attached device and
reports each green or red (`user-stories/reports/run.json`).

Some stories break the network ("Blink is down", a list that cannot load). That happens
outside the app: `pnpm stories:fixtures` also starts a proxy in front of the local backend, at
`APP_PORT_BASE` + 5, which passes everything on but what the story breaks
(`@blinkbitcoin/story-contract/network`), and plays BTC Map under `/btcmap`. Send an Android device's
backend port to it before the run: `STORY_PROXY_PORT=8085 pnpm connect:android` with
`APP_PORT_BASE=8080`. Without that the app talks to the backend directly and such a story fails.
An iOS simulator has no route to the proxy yet.

The same stories also run in Jest, with no emulator, and that is what CI plays on every pull
request: [User Story Tests](./user-story-tests.md).

The same flows run in a browser, without a device, on the app drawn by react-native-web:
`pnpm stories:browser:serve` builds and serves it, `pnpm stories:browser` runs them against the same
backend and fixtures ([`web/README.md`](../web/README.md)). It is the quick way to run a story
while working on a screen; what is about the phone itself still needs the emulator.

Story flows start from a clean app (`launchApp: clearState`). On Android that also erases
where the debug app finds Metro, which `pnpm connect:android` set, so the app falls back to
Metro's default port. Run the stack on the CI ports when running story flows locally:
`APP_PORT_BASE=8080` for `make backend-up`, `pnpm start` and `pnpm stories:fixtures`.

### Non-custodial stories need a build with the Breez key

A non-custodial wallet runs on the Breez SDK, and the app is built with its key
(`react-native-config`, read at build time). The story contract counts on it
(`available: ['credentials:breez']` in `user-stories/story-contract.config.mts`), so a
non-custodial flow run on a build without it fails. Keep the key in the git-ignored
`.env.local` (`export BREEZ_API_KEY=…`, as `.env.local.example` lists it), then build the
debug app from a file holding that line alone, so nothing else in `.env.local` is compiled in:

```bash
grep '^export BREEZ_API_KEY=' .env.local | sed 's/^export //' > /tmp/breez.env
(cd android && ENVFILE=/tmp/breez.env ./gradlew :app:assembleDebug); rm /tmp/breez.env
```

A non-custodial variant's account flow (`user-stories/adapter/fixtures/account.yaml`) makes the
wallet through the app's own screens, in the mode the fixture says (Enhanced by default). It
runs on Breez's regtest network, which needs the emulator online; the Dollar balance is not
available there, and the wallet starts empty.

### The kind of account a story runs in

Every story in blink-stories carries `@custodial`, `@non-custodial`, `@any` or `@logged-out`
above its Feature line, or on each Scenario when they differ (blink-stories `structure.md`).
The tag decides the account each flow starts in: `@any` runs once in each kind. A story
without a tag is invalid and gets no flow until it is tagged upstream; the kind is never
guessed here (`user-stories/story-contract.config.mts`, `namespaces`).

### E2E coverage of the stories

What app code the story flows reach, and what none does
(`@blinkbitcoin/story-contract` coverage):

1. `STORY_COVERAGE=1 APP_PORT_BASE=8080 pnpm start --reset-cache`: Metro instruments the files
   Jest's coverage counts, and the app sends its counters to the fixture service. No other
   bundle has any of it.
2. `APP_PORT_BASE=8080 pnpm stories:fixtures --coverage`: the fixtures, and the coverage
   service, which clears what an earlier run collected.
3. `STORY_FIXTURES_URL=<url> pnpm stories:emulator --coverage`: the flows say which story runs, and
   where their setup (the login) and their steps begin and end, so only
   what each story's own steps run counts; what only setup ran is marked "setup only".
4. `pnpm test:coverage` (Jest's report, to compare with), then `pnpm stories:coverage`: the
   reports in `coverage-e2e/` (`stories.json` by story) and
   `user-stories/reports/e2e-gaps.md`, what no story reaches, beside Jest's coverage and
   knip's findings. The product owner records a verdict on each gap in
   `user-stories/coverage-decisions.json`: `needs-story`, `delete` or `keep: <reason>`.

## Writing a flow

- Add it to `flowsOrder` in `.maestro/config.yaml`; each flow starts where the previous one
  left the app.
- Find elements the way a person does: by their visible text, or by their accessibility
  label when there is no text (an icon button). Not by `testID`: a flow that taps something no
  one can see or name proves less about the app. The suite runs in English, against staging,
  so write the text staging shows (a button can differ between backends: staging's
  "Continue" is production's "Choose method").
- Flows that log in or move money run against the local backend
  ([Local backend](./local-backend.md)): any phone number logs in there, no captcha or SMS, and
  regtest funds are free. `local-phone-login` covers the smoke login path, and the full story
  corpus lives in `.maestro/stories/` (executable in shards via `@blinkbitcoin/shard-runner`).

## Running locally

Inside the Nix shell, which provides Maestro and the Android tools, with an emulator running
and Metro up (`pnpm start`):

```bash
cd android && ./gradlew :app:assembleDebug && cd ..   # android/app/build/outputs/apk/debug/app-debug.apk
make test-e2e-android
```

Start Metro with `pnpm start`, which runs it on this checkout's port.

The script installs the APK, launches the app and runs the suite, once more on a failure.
It runs on this checkout's own ports (`pnpm exec ports`), so two checkouts can run their
suites side by side on two emulators; the APK keeps Metro's default port, and the launch
points it at this checkout's Metro.
Reports, the screen recording and logcat land in `.maestro/output/` (gitignored). The run
clears the app's data first, as CI starts from a fresh install, and only a debug build's
(`dev/bin/clear-dev-app.sh`): debug builds share `com.galoyapp` with the Play Store app, so
on a phone that holds the real app it stops instead. Then the suite begins on staging,
and `local-phone-login` switches to the local backend, which the setup hook starts
(`dev/bin/e2e-setup.sh`).
