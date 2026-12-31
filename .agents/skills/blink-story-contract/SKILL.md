---
name: blink-story-contract
description: Author, simplify, and canonically express Blink user stories so they deterministically compile into Maestro E2E flows and pass green on the Android emulator. Use whenever writing new user stories, simplifying freeform Gherkin expressions, adding deterministic step matchers, expanding app-map routes, or debugging red story flows in blink-mobile.
---

# Blink Story Contract — Authoring & Deterministic Matcher Skill

This skill extends the shared `story-contract` skill (`blinkbitcoin/shared-workflows/plugins/story-contract`) with Blink Mobile's **canonical Gherkin vocabulary**, **simplification rules**, and **deterministic step-matcher conventions** for `user-stories/` powered by `@blinkbitcoin/story-contract`.

The goal: every user story compiles **1:1 and deterministically** (no LLM guesswork) into a Maestro E2E flow that verifies real app behavior on the Android emulator against the local Galoy backend + Breez Spark regtest.

---

## 1. Story Simplification Rules (Freeform → Canonical Gherkin)

When simplifying an imported or drafted `.feature` file so it compiles deterministically:

1. **Keep the story's identity intact:**
   - Preserve `@id:...`, `@area:...`, `@group:...`, `@shot:...` / `@no-shot:...`, and account namespace tags (`@custodial`, `@non-custodial`, `@any`, `@logged-out`).
   - Preserve `Scenario:` names. After editing `.feature` files, refresh scenario hashes in `user-stories/index.json` so `make check-stories-verify` stays green.
2. **Split compound `Given` preconditions into composable lines:**
   - `story-contract` automatically merges multiple `runFixture('account', ...)` requests in a scenario.
   - Instead of:
     `Given I am logged in to a custodial account at Level 1 with the username "satoshi"`
   - Write:

     ```gherkin
     Given I am logged in to a custodial account at Level 1
     And my username is "satoshi"
     ```

3. **Never omit the starting screen:**
   - Every scenario begins on Home (when logged in) or Get Started (when `@logged-out`).
   - Always navigate explicitly (`Given I am on "Settings"`, `When I open "Send"`, `When I open Settings and tap "Security and privacy"`).
4. **Eliminate ambiguous pronouns and unstated context:**
   - Replace `"When I tap it"`, `"Given the modal is open"`, `"When the user opens its sheet"` with the concrete button, modal title, or screen name from `app/i18n/en/index.ts`.
5. **Distinguish static UI chrome from dynamic runtime/fixture values:**
   - Static English UI strings (checked at compile time against `app/i18n/en/index.ts`): `Then I see "Send"`, `When I tap "Next"`.
   - Dynamic/fixture values (usernames, addresses, formatted balances, typed values — matched via `dynamicText`): `Then I see text "satoshi@blink.sv"`, `When I tap text "maria"`.
6. **Always prove the screen has drawn before asserting absence:**
   - `expectNotVisible` requires an earlier `expectVisible` / `expectBelow` / `expectEnabled` since the last move (`navigateTo(...)` automatically provides the screen's landmark).
7. **Real-API-First & Plain-English Preconditions (enforced at compile time):**
   - **Real backend / SDK first:** Always prefer real local Galoy backend + Spark regtest fixtures (`account`, `user`, real Lightning funding) over mocks.
   - **Transport fault switches second:** For outages and ambiguous sends, use the transport-level switches (`Given Blink is down`, `Given the address server is down`, `Given custodial sends drop the answer`).
   - **Boundary mocks last, always in plain English:** Only add a `dev-scenario` boundary mock for genuinely un-forceable edge cases (rate limits, KYC/card states, mid-flight exchange-rate moves), and never add dev logic that contradicts real staging/production behavior.
   - **Raw `Given dev scenario "<key>" is active` is forbidden and rejected by `pnpm stories:compile`.** Every `dev-scenario` fixture MUST be mapped behind a human-readable domain phrase in `user-stories/adapter/steps/preconditions.mts` (e.g. `Given the payment status check stays pending`, `Given the on-chain network fee is 500 sats`, `Given my non-custodial Dollar balance holds 500 cents`).
8. **Be honest about external/hardware blockers:**
   - Never fake or weaken an assertion to make an unrunnable story pass.
   - Stories requiring unavailable external backends or hardware must declare a capability requirement so they classify cleanly as `blocked` or `device-only`:
     - `physical-device:camera`, `physical-device:biometrics`, `physical-device:nfc`
     - `backend:card` (Blink Card / MeaWallet)
     - `backend:device-account` (Trial Level 0 device accounts)
     - `backend:spark-dollar-token` (Dollar / Stable Balance on non-custodial regtest)
     - `backend:non-custodial-funding` (Funded non-custodial wallet on Spark regtest)
     - `backend:bundled-js` (Offline cold-restart where airplane mode blocks Metro)
     - `backend:fault-injection` (Simulated server errors, slow connections, mid-flight price/fee shifts)
     - `backend:region-gate` (Sanctioned / restricted region / wind-down)
     - `backend:btcmap` (Live btcmap.org submission)

---

## 2. Canonical Gherkin Vocabulary

### Preconditions (`Given`)

| Canonical Step                                                                                                                                                                           | Effect                                                                              |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `Given I am logged in to a custodial account`                                                                                                                                            | Fresh custodial account (Level 1) on local backend                                  |
| `Given I am logged in to a custodial account at Level {int}`                                                                                                                             | Custodial account at Level `1` or `2`                                               |
| `Given my username is {string}`                                                                                                                                                          | Claims username fresh for the account                                               |
| `Given my Bitcoin Balance holds {int} sats`                                                                                                                                              | Funds custodial BTC wallet over local Lightning                                     |
| `Given my Dollar Balance holds ${int}`                                                                                                                                                   | Funds custodial USD wallet over local Lightning                                     |
| `Given I am logged in to a custodial account with transactions`                                                                                                                          | Funded custodial account with received tx                                           |
| `Given I have contacts {string}`                                                                                                                                                         | Comma-separated contacts the account has paid                                       |
| `Given {string} exists and is not in my contacts`                                                                                                                                        | Creates fresh named Blink user                                                      |
| `Given my active account is non-custodial`                                                                                                                                               | Fresh non-custodial wallet (Enhanced Mode)                                          |
| `Given my active account is non-custodial in Incognito Mode`                                                                                                                             | Fresh non-custodial wallet (Incognito Mode)                                         |
| `Given I am not logged in`                                                                                                                                                               | Starts on Get Started screen                                                        |
| `Given the non-custodial feature flag is on/off`                                                                                                                                         | Sets developer-screen feature switch                                                |
| `Given I am on {string}`                                                                                                                                                                 | Navigates to any screen in `app-map.json`                                           |
| `Given I am on {string} with {string} on/off`                                                                                                                                            | Navigates to screen and sets switch state                                           |
| `Given the {string} modal is open`                                                                                                                                                       | Opens known modal (`"Set Lightning address"`, `"Share your wallet logs"`, etc.)     |
| `Given a PIN is set`                                                                                                                                                                     | Sets PIN `1234` via Security and Privacy                                            |
| `Given a second custodial profile is saved`                                                                                                                                              | Saves a custodial profile before creating a non-custodial wallet (`extraCustodial`) |
| `Given a Spark dollar token is configured`                                                                                                                                               | Enables regtest USDB token for non-custodial Dollar/Stable Balance stories          |
| `Given a funded non-custodial wallet on regtest`                                                                                                                                         | Funds a live regtest non-custodial wallet (requires `credentials:breez`)            |
| `Given my non-custodial wallet is funded with {int} sats` / `Given my non-custodial Dollar balance holds {int} cents` / `Given my non-custodial wallet holds {int} sats and {int} cents` | Seeds non-custodial BTC/USD balances via `preconditions.mts`                        |
| `Given live BTCMap submission is available` / `Given live BTCMap submission is available near El Zonte`                                                                                  | Enables local BTC Map fixture dataset (optionally centered near El Zonte)           |
| `Given a restricted region gate is active`                                                                                                                                               | Enables `__DEV__`-only `restrictedRegion` dev switch                                |
| `Given Blink is down`                                                                                                                                                                    | Sets `GraphQL API` outage switch to `Refused`                                       |
| `Given the address server is down`                                                                                                                                                       | Sets `LNURL server` outage switch to `Refused`                                      |
| `Given custodial sends drop the answer` / `fail before sending` / `custodial send history lookups fail`                                                                                  | Enables `__DEV__`-only `SendFaultMode` on Local/Staging                             |

### Actions (`When`)

| Canonical Step                                                                       | Effect                                                                                   |
| ------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| `When I open {string}`                                                               | Navigates via `app-map.json`, or taps label                                              |
| `When I open Settings and tap {string}` / `When I tap {string} in Settings`          | Opens Settings, scrolls to row (centered), taps it                                       |
| `When I scroll to {string}` / `When I scroll to text {string}`                       | Scrolls until static or dynamic text is visible (centered)                               |
| `When I scroll up to {string}`                                                       | Scrolls up until static label is visible                                                 |
| `When I scroll to and tap {string}`                                                  | Scrolls to label and taps it                                                             |
| `When I tap {string}` / `When I press {string}`                                      | Taps static UI label (exact-case preferred)                                              |
| `When I tap text {string}` / `When I tap text containing {string}`                   | Taps dynamic/fixture text (`dynamicText` / substring regex)                              |
| `When I tap the {string} icon`                                                       | Taps by accessibility label (`a11y`)                                                     |
| `When I select country {string}`                                                     | Opens country picker, filters by name, taps country row                                  |
| `When I confirm the recipient address`                                               | Checks recipient confirmation box and taps `"I'm 100% sure"`                             |
| `When I tap the pending deposit pill`                                                | Taps the pending deposit pill on Home                                                    |
| `When I expand the place sheet`                                                      | Swipes up on `"Navigate"` to expand the map `PlaceSheet`                                 |
| `When I wait {int} seconds`                                                          | Waits for async UI/region/timer transitions to settle                                    |
| `When I type {string}`                                                               | Types into focused field                                                                 |
| `When I type {string} into {string}`                                                 | Taps field label, types value, hides keyboard                                            |
| `When I type {string} and tap {string}`                                              | Types into focused field, hides keyboard, taps button                                    |
| `When I switch {string} on` / `off`                                                  | Toggles switch into target state and verifies                                            |
| `When I swipe {word}` / `When I swipe {word} on {string}` / `When I pull to refresh` | Swipe gesture (`up`, `down`, `left`, `right`), optionally starting on a specific element |
| `When I enter {string} on the keypad` / `When I enter {string} sats on the keypad`   | Enters digits (including `.` for decimal fiat amounts) on the amount keypad              |
| `When I swipe the QR code {word}`                                                    | Swipes directly on Receive's `QR-Code` carousel (`a11y('QR-Code')`)                      |
| `When I slide to send` / `When I slide to transfer`                                  | Slides confirmation slider right                                                         |
| `When I open the deep link {string}`                                                 | Opens `blink://...` URI via Maestro `openLink`                                           |
| `When I press back` / `When I hide the keyboard`                                     | Device back / dismiss keyboard                                                           |
| `When I restart the app` / `When I open the app`                                     | Cold restart (`launch({ clearState: false, stopApp: true })`)                            |
| `When I background and return to the app`                                            | Background then foreground without stopping (`clearState: false`)                        |
| `When I go offline` / `When I go back online`                                        | Toggles airplane mode                                                                    |

### Assertions (`Then`)

| Canonical Step                                                                     | Effect                                                                                                                      |
| ---------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `Then I see {string}`                                                              | Asserts static UI text is visible                                                                                           |
| `Then I see {string} and {string}`                                                 | Asserts two static UI texts visible                                                                                         |
| `Then I see {string}, {string} and {string}`                                       | Asserts three static UI texts visible                                                                                       |
| `Then I see text {string}` / `Then I see text containing {string}`                 | Asserts dynamic/fixture text is visible (`dynamicText` / substring regex)                                                   |
| `Then I see text starting with {string}`                                           | Asserts prefix match (`textStartsWith`) — ideal for ticking countdowns (`Try again in`, `Save it now`) and ETAs (`Economy`) |
| `Then the PIN keypad is shown`                                                     | Asserts PIN keypad digits (`1`, `9`, `0`) on cold-start app lock (where `helperText` is empty)                              |
| `Then I see the {string} icon`                                                     | Asserts element with accessibility label (`a11y`) is visible                                                                |
| `Then the toast {string} appears`                                                  | Matches `BlinkToast` (`(.*\. )?<label>`)                                                                                    |
| `Then I do not see {string}` / `Then there is no {string}`                         | Asserts static UI text is absent (after screen proof)                                                                       |
| `Then there is no {string} row` / `button` / `card` / `group`                      | Asserts element absent                                                                                                      |
| `Then {string} is enabled` / `disabled`                                            | Asserts `enabled: true/false`                                                                                               |
| `Then {string} is below {string}`                                                  | Asserts relative vertical position (`expectBelow`)                                                                          |
| `Then the top row shows {string} and the bottom row shows {string}`                | Asserts top/bottom row order (`expectBelow`)                                                                                |
| `Then {string} is switched on` / `off`                                             | Asserts switch checked state (`expectSwitch`)                                                                               |
| `Then the {string} screen opens with the {string}, {string} and {string} switches` | Asserts screen + 3 real switches (`expectSwitch(target, null)`)                                                             |
| `Then the {string} row reads {string}`                                             | Asserts row label + value                                                                                                   |
| `Then the app returns to Get Started`                                              | Asserts unique Get Started logo a11y + Create button                                                                        |
| `Then the login method screen opens`                                               | Asserts unique `LoginMethodScreen.title`                                                                                    |
| `Then the receipt opens`                                                           | Asserts `Amount` and `Recipient` on `SendBitcoinCompletedScreen`                                                            |

### Android UI Gotchas (Verified on Emulator)

- **Local instance addresses:** Local Galoy uses `@10.0.2.2:3000` (not `@blink.sv`).
- **`BlinkToast`:** Renders `accessibilityLabel="[text1, text2].join('. ')"` (`"Success!. <msg>"`); always use `the toast "..." appears`.
- **`DisplayCurrencyScreen`:** Rows render `"${id} - ${name} - ${flag}"` (e.g. `"EUR - Euro - 🇪🇺"`). Selecting a currency dismisses the keyboard automatically (`Keyboard.dismiss()`). On other screens with a focused `TextInput`, remember Android hardware `back` dismisses an open keyboard before navigating back.
- **Auto-presented forced-conversion modal (intended product behavior):** With a non-zero Dollar balance and a restricted region gate active, `ConvertDollarToBitcoinModal` (`"Dollar Balance is not available in your region"`) intentionally presents automatically once region checks + Remote Config settle — do not tap `"Transfer"` while it is already open (that taps the modal's button).
- **`HiddenBalancePlaceholder`:** Uses `accessibilityLabel="Balance hidden"` (not `"****"`).
- **`SendWalletSummary`:** Uses `accessibilityLabel="Switch to Dollar"` / `"Switch to Bitcoin"`.
- **`QRCarousel` on Receive:** Sits in the top third; use `When I swipe the QR code left` (bare `swipe left` misses it).
- **Combined Settings & API key rows:** Settings rows render `"Display currency: EUR"`, `"Idioma: Español"`, `"Language: Set by OS"`, `"Mode: Incognito"`; revoked API key rows render `"Read, Receive · Revoked"` and revoke via `I tap the "Revoke" icon`.
- **Non-custodial backup entry:** On a fresh wallet, Settings shows `"Your funds are at risk"` → `"Manual backup"` (not `"Backup phrase"`).
- **Level 0 trial accounts & quiz rewards:** Local fixtures support `level: '0'` (signed with the quickstart's dev App Check JWKS via `/auth/create/device-account`) and `quizRewards: 'true'` (sets `phoneMetadata` + `accountips` in local MongoDB).
- **`navigateTo` after moving:** `navigateTo` declines once earlier steps have moved off the start screen; after `I press back` to Home, tap `"Transfer"` / `"Settings"` explicitly instead of `I open "Transfer funds"`.

---

## 3. Adding Deterministic Matchers & Routes

1. **Add screen routes** in `user-stories/adapter/app-map.overrides.json`, then regenerate with `pnpm stories:app-map`.
2. **Add step definitions** in `user-stories/adapter/steps/` (`canonical.mts`, `preconditions.mts`, `screens.mts`, or internal slices under `user-stories/adapter/steps/internal/` — `assertions.mts`, `device.mts`, `gestures.mts`, `interaction.mts`, `money.mts`, `navigation.mts`, `state.mts` — which are re-exported by `steps.mts`).
   - Use `appString('Section.key')` for static UI labels so renames fail at compile time.
   - Use `dynamicText(value)` ONLY for runtime/fixture data (usernames, addresses, amounts).
   - Add unit tests in `steps.test.mts` — **100% line/branch/function coverage is enforced**.
3. **Compile, report, and verify:**

   ```bash
   pnpm stories:compile && pnpm stories:report && make check-stories
   ```

---

## 4. Running & Verifying on Android Emulator

1. Start local backend: `APP_PORT_BASE=8080 make backend-up`
2. Build debug APK with Breez key (key only in git-ignored `.env.local`; delete temp file right after):

   ```bash
   grep '^export BREEZ_API_KEY=' .env.local | sed 's/^export //' > /tmp/breez.env
   (cd android && ENVFILE=/tmp/breez.env ./gradlew :app:assembleDebug); rm -f /tmp/breez.env
   ```
3. Boot 6 GB scratch AVD (`story-scratch`), start Metro (`APP_PORT_BASE=8080 pnpm start --reset-cache`, add `STORY_COVERAGE=1` only for coverage runs), start fixtures (`APP_PORT_BASE=8080 pnpm stories:fixtures`), and `adb reverse tcp:8081 tcp:8081 && adb reverse tcp:8082 tcp:8082 && adb reverse tcp:8084 tcp:8084`.
4. Run fast per-area verification:

   ```bash
   STORY_FIXTURES_URL=http://127.0.0.1:8084 pnpm stories:emulator --area settings
   ```
5. Tear down when done: stop backend/Metro/fixtures/emulator, delete `story-scratch`, `android/app/build`, `android/.gradle`, and run `make ci`.
