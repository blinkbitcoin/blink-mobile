# The Jest data adapter

Runs the end-to-end user stories in Jest, with no emulator, simulator or phone.

"Data" is the point of the name. The app's real JavaScript runs in Node, and React keeps each
screen as a tree of elements in memory. A story reads that tree to see what is on screen, and
calls an element's own handler to tap it. Nothing is drawn. The Maestro flows run the same
stories on a real phone screen; this adapter runs them on the screen's data.

|                      | Maestro flow       | Jest data test                           |
| -------------------- | ------------------ | ---------------------------------------- |
| The app's JavaScript | real, on the phone | real, in Node                            |
| Native code          | real               | replaced by the virtual phone (`phone/`) |
| The screen           | drawn              | a tree of elements                       |
| The Blink backend    | the local one      | the same local one                       |
| Time for a story     | 30 to 120 s        | a few seconds                            |

Both come from the same plan: story-contract compiles each story to a list of actions, the
Maestro output writes a flow from it and `compile/emit.mts` writes a Jest test from it. The
flows that log the app in (`adapter/fixtures/*.yaml`) are written once, as Maestro flows, and
`driver/maestro-flow.ts` runs those same files here.

What it cannot prove: how a screen is laid out, the keyboard, native code, the real build.
A small set of stories stays on a phone for that.

- `compile/` writes `stories/` (generated, one test per story plan): `plans.mts` reads the
  plans, `story-file.mts` turns one into its test, `emit.mts` writes the files, or with
  `--check` fails naming each one missing, out of date or left over.
- `driver/` carries out a plan's actions on the element tree. Nothing in it knows this app.
- `phone/` is the virtual phone: one state (storage, keychain, links, network, files) that every
  native library's stand-in reads and writes, and that outlives an app restart.
- `app/` is this app's part: its root, its fixture service, the hosts its phone may reach.

Every story runs twice, as Android and as iPhone (the two projects of `jest.config.ts`).

    node user-stories/jest-data/compile/emit.mts
    pnpm exec jest -c user-stories/jest-data/jest.config.ts --selectProjects android

It needs the local backend and the fixture service (`user-stories/adapter/fixtures/serve.sh`).

## Its own tests

    make check-stories-data-adapter

What is played here is only as good as its likeness to a phone, so the adapter has tests of
its own, which need no backend: the generator's (`compile/*.test.mts`) and, on both phones,
those of the driver, the virtual phone and the app's part (`*.test.ts(x)` beside each file,
`jest.tests.config.ts`). Each half fails below 100% coverage. A driver test draws a small
screen of its own (`driver/test-app.tsx`) and, as often as what works, checks what must
fail: a story that passes when it should not is the worst this adapter can do.

## Five kinds of story the generator marks

- **Needs a physical phone** (a camera, an NFC reader, a finger: the plan's `physical-device:*`
  requirements). Its Maestro flow is skipped without one. Here `app/hardware.json` says in
  words what the story holds in its hands ("the camera sees an invoice", "the card at the reader
  is damaged", "the person confirms, then leaves the prompt"), `app/hardware.ts` knows what each
  word puts before the phone, and the story runs with it from the end of its setup. What is
  simulated is the hardware and what its library's native side answers; that a real lens reads
  the code is still for a physical phone to show. A story the list does not have is written as a
  skipped test that says why.
- **Blocked** (story-contract's own status: the plan needs a backend or credentials the
  configuration's `available` does not list, such as `backend:fault-injection`). Written as a
  skipped test that says what it needs: `story-contract run` leaves its flow out too.
- **On a release build** (the plan needs what `app/builds.json` lists for a release build:
  `backend:bundled-js`, which the step library's "a standalone bundled build is running"
  carries). The setup the Maestro flows run on has no such build, so `contract.available`
  does not list it and the flow stays blocked; this adapter has one (below), so the
  generator works out story-contract's own status with it added and writes the story as
  `story.onReleaseBuild(...)`.
- **Told its own way by an iPhone.** The plans are compiled for Android, and every story runs
  as an iPhone too. Where the app words a thing another way there ("Google Drive", "Apple
  iCloud"), or gives an iPhone an element's label in place of the text inside it (a greyed row
  is one element, "Dollar, not available in your region"), the step names both:
  `{ text: 'Google Drive', iphone: 'Apple iCloud' }`. `app/iphone.json` holds the wordings, the
  labels by story, and the stories whose step back is the swipe from the edge, or the one
  button a prompt has there.
- **About one phone.** Where the phones do different things after the same tap, the story has a
  scenario for each, which says so in its first step: `Given I am on Android`, `Given I am on an
  iPhone` (onboarding-032). Written as `story.onAndroid(...)` and `story.onIphone(...)`: run in
  that phone's project, skipped in the other's.
- **Android only** (`androidOnly` in `app/iphone.json`, each with why). A story about what only
  Android has, or one whose text or element an iPhone gives no test: the app hides it from
  VoiceOver. Written as `story.onAndroid(...)`: run
  in the `android` project, skipped in the `ios` one with the reason. The driver is never made
  to see or guess more than a real iPhone gives, so that such a story passes: the step is
  corrected for both phones (an override in `user-stories/overrides`), or the story stays here.
- **Takes a fixed username for its own account, or needs it or a fixed email address free**
  (`app/exclusive.json` lists the fixture parameters that do). The fixture takes the name from whoever holds it, so two
  of these at once, or one beside a story that pays that user, pull the user away from under
  each other. They are named `.serial.story.spec.tsx` and run one at a time, after the rest.
  A story that only names another user (a contact, a recipient) is not one of them: the
  fixture service makes that user once and every story shares it.

      pnpm exec jest -c user-stories/jest-data/jest.config.ts --testPathIgnorePatterns '\.serial\.story' --testPathIgnorePatterns /node_modules/
      pnpm exec jest -c user-stories/jest-data/jest.config.ts --runInBand -- '\.serial\.story'

  Never two Jest runs against one backend while the second pass goes.

## A release build

To the app's own code a release build is one thing: the developer flag (`__DEV__`) is off,
because Metro writes it into a store bundle as `false`. Nothing here compiles it in, so the
phone keeps which build is installed (`phone().build`) and every start of the app, which loads
every module anew, sets the flag to match: the same JavaScript, with the developer screen,
the test links, the developer switches and scenarios all gone, as the app's own code gates
them. Clearing the app's data keeps the build. `NODE_ENV` stays as Jest has it, so React
itself runs as in every other story; the app reads only `__DEV__`.

- **Blink's production API is played by the local backend.** A release build starts on
  `api.blink.sv` and nothing sends it elsewhere. A test never reaches production, and the
  local backend is the same software, so it answers in its place (`app/story.ts`), as it does
  for staging. Every other production host is out of reach, and a story that asks one fails
  naming it.
- **What only a debug build has fails by name.** The account fixture logs the app in with a
  test link and the dev-switch fixture sets a switch with one; a release build takes such a
  link as one it does not know and does nothing. The story would go on without what it set
  up, so opening one on a release build fails the step, saying what the link was for
  (`debugOnly` in `app/story.ts`). A logged-out start asks nothing of the link, and goes
  through as on a phone.

- **App Check gives it no token.** A release build has the phone itself vouch for it (Play
  Integrity on Android, App Attest on an iPhone), which an emulator and a simulator cannot
  do, and neither can the virtual phone until a story says so (`phone().attested`): Firebase
  then gives no token and the library's `getToken` fails, as on an emulator. A debug build
  shows its debug token and gets one on any device, as before.
- **So a code request meets the human check.** On Blink's production
  servers a phone number's code request must first prove it is human: with the App Check
  token, or without one through a captcha. Without a token the app asks the backend for a
  captcha challenge. The local backend has no captcha provider (GeeTest's servers stand
  behind Blink's) and answers "Captcha provider is unavailable", which the app reports as a
  failed human check. In onboarding-060 nothing is played: that is the local backend's own
  answer. In onboarding-014 a person solves the captcha: Blink's two answers, the challenge
  and that the solved one is taken, are played (`captcha-challenge` and `captcha-passed`,
  `adapter/fixtures/network-fault.mts`), and GeeTest's window is `phone/captcha.ts`. Its puzzle
  is not there: the window reads "GeeTest captcha" and a tap on "Solve" is a person who gets
  it right, words that are this phone's own. That GeeTest's real window opens and works is for
  a person on a real phone to show.

`STORY_NETWORK_LOG=<file>` keeps every address the app asked for, and where the request went,
one line each: the proof that a run stayed on the computer.

## What the phone draws over the app

An alert, a share sheet and Android's permission question are the system's, not the app's, so
they are not in the element tree. The virtual phone keeps them as dialogs
(`phone().running.dialogs`); while one is up it is all a story sees, a tap on a button answers
it, and Back closes one the app allowed to be closed.

The in-app browser (`react-native-inappbrowser-reborn`) is such a window too: Chrome's custom
tab on Android, a Safari view on an iPhone. It reads the page's address and its way out
("Close tab", or Safari's "Close"), not the page, which the virtual phone cannot reach. Back
or that button closes it and the app is told `cancel`; while it is up on Android the app is
in the background, as it is behind another activity.

A `Modal` is a window over the app on both phones. On an iPhone so is react-native-screens'
overlay over the whole window when it says it is modal (`FullWindowOverlay` with
`unstable_accessibilityContainerViewIsModal`): what is under it is hidden from a test, as
from a screen reader, so a "Close" on the screen below is not the one a tap finds.

## What the phone tells a stack's screens

A stack of screens (react-native-screens) is a native view: it shows its last screen, moves
one screen in and the other out, and tells each when it is about to appear or disappear and
when that is over. `phone/screens.tsx` does the telling, in the library's order and after its
own transition times (on Android from its animation files; on an iPhone the system's push),
so a screen that waits for its transition to end (`transitionEnd`) gets there. The move itself
is not drawn: the new screen is the screen from the moment the stack holds it, and until the
move is over the screen counts as still changing, so a tap waits for it as Maestro does.

## Non-custodial stories and the wallet's network

With `STORY_BREEZ_NODE` set, the wallet library is the real one (its build for a computer), on
its test network, and needs the app's key in the environment. A phone makes a new wallet for
every story; `STORY_WALLET_DIR` names a folder where a run keeps one recovery phrase per Jest
worker, so each new wallet of that worker is the same one and a run makes a handful of
wallets on that network, not one per story. Keep that folder out of the repository.

The two packages differ in shape, and `phone/wallet.ts` gives the app the phone's: an error
arrives as the phone package's class for its kind (`SdkError.InvalidInput`, not one generic
error), the signers a recovery phrase gives are there without a connected wallet
(`defaultExternalSigners`, which the backup screens read the wallet's identity from), and the
library's log is written to `sdk.log` in the folder the app names and handed to the app's
listener, so sharing the logs has a file to share. An error's fields other than its text and
guide link are not carried by the computer build, and stay empty.

## What the local backend must allow

A full run needs more than the backend's defaults give, on an emulator as much as here:

- logins: past a number of logins from one computer it refuses them all for hours, and it
  counts them per phone number too; every test account logs in from the one computer, and the
  login stories fail some on purpose. The setup of each custodial account starts the
  computer's count over (`adapter/fixtures/local-backend.mts`);
- the outside Lightning node's channels: one run of the custodial stories pays out about 11
  million sats, more than the quickstart's channel holds;
- the quiz reward account: in the quickstart it is half made (no status, no Dollar wallet,
  no display currency or level) and its wallet is empty, so no quiz story can be paid until
  it is completed and funded. The backend also counts quiz answers per computer for a week,
  which one run uses up: the account setup starts that count over (`quizRewards`,
  `adapter/fixtures/local-backend.mts`).

## What the local backend does not have

The app asks for fields the open-source backend's schema lacks (`app/story.ts`,
`absentOnBackend`: the welcome profile, the card holder). Its router refuses such a request
with HTTP 400, the app retries it five times and then shows "Error. Status code: 400" over
whatever toast the story is looking for, and re-renders the Settings rows under a tap. The
virtual phone's network answers these requests itself, as a GraphQL server that does not
know the field answers (an error in the body, status 200), so the app neither retries nor
caches anything and its own fallbacks apply (`phone/absent-fields.ts`). Every other request
goes to the backend untouched.

## An outside server the test plays

A test-network wallet keeps its mode (Enhanced or Incognito) on Blink's LNURL server, which
for that network is Blink's staging: a restore asks it for the mode, and with no answer asks
the person. A test never reaches staging, and the app has no setting that sends a wallet to a
local server, so the test plays that server for the two routes of the app's own client
(`app/lnurl-server.ts`, named in `servers` of `app/story.ts`): the phone's network hands it
the request and returns its answer. It knows no wallet when a story starts, answers a restore
as the real server answers for one it was never told of (404, "user not found"), and keeps
the mode the app then tells it. Each answer was taken from the real server, whose image the
local backend runs under a host name the app does not sign for. The wallet library asks the
same route for the wallet's Lightning address and gets the same "not found"; the server's
other routes are not played, and stay out of reach.

An emulator run is not sealed this way: there the same request goes to Blink's staging.

## What a story breaks on the network

A story that needs Blink down, or one request failing or never answered, breaks it on the
network and not with code in the app. A fault is a name and a rule
(`adapter/fixtures/network-fault.mts`): which of the app's requests, by GraphQL operation
name, and what happens to them.

- **One set of rules, two places.** Here the virtual phone's network applies them
  (`phone/system.ts`). For an app on an emulator the story proxy does
  (`adapter/network/proxy.mts`, started by `pnpm stories:fixtures` in front of the backend,
  with the device's backend port sent to it by `dev/bin/connect.sh`). Both read the rules
  through the same module, `adapter/network/rules.mts`.
- **Asked for like any fixture.** `network-fault { name, on }` turns one on or off during a
  story. An account that must start with one asks for it itself (`account { faults }`): it
  is then on before the login, which is the only way to a state where the app never loaded
  something, since what the app has loaded once it keeps and shows.
- **Every story starts with the network whole**: the account fixture clears what the one
  before left on.
- **Holding the two to each other.** `STORY_PROXY_PORT=<port>` sends this adapter's app
  through the proxy too, and the phone then applies nothing itself: the same stories pass
  both ways, or the two disagree. One story at a time (`--runInBand`), since the proxy is
  one for the whole backend.
- **What it cannot reach:** a request that never crosses the app's network, such as the
  wallet library's own; and which fields a request asks for, since the app sends a hash in
  place of the query's text.
- **Three things a fault can do** (`adapter/network/rules.mts`): refuse the connection, hold
  the request without an answer, or answer it itself. The last is for what the backend under
  test cannot be brought to say: `two-factor-removal-refused` answers the app's request to take
  two-factor off with Blink's refusal for the balance. The account it is asked of really has
  two-factor on (the account fixture's `twoFactor`, set up on the backend as a person does it),
  so a wrong code needs no fault at all: the backend itself says it is wrong.

## Passwords saved outside the app

The app can save a wallet's recovery phrase to the person's password manager, which is not
the app's and outlives it.

- **Android:** the phone has a password manager only when a test gives it one
  (`phone().passwordManager.present`), as an emulator out of the box has none: a save then
  lands there and a read gets it back (`phone/sdk.ts`). Without one a save finds nowhere to
  go, which is what the stories about it see today.
- **iPhone:** the phrase goes to the iCloud Keychain, an item apart from one that stays on
  the phone (`phone/storage.ts`), and it survives the app being installed again.
- `phone/password-manager.test.tsx` holds both to the app's own backup code.
- **On an iPhone the app offers it behind a flag**, `iosPasswordManagerEnabled` in Remote
  Config, off by default. The stories say which they are about ("Given the password manager
  is enabled on iOS", or "is not enabled on iOS"), and the app's developer switch sets it
  (`dev-switch { name: ios-password-manager }`). With it on, account-019 saves the phrase to
  the iCloud Keychain with the app's own code.
- On Android the story where a save succeeds (account-019) still uses the app's test scenario,
  since an emulator has no password manager to save to. A two-factor setup key goes through an
  iPhone's share sheet instead (onboarding-032).

## The places on the map

A map story's places are BTC Map's answers, played by the test: six named places around
El Zonte and a knot of twelve pins (`adapter/network/btcmap.mts`), worded as BTC Map's own
servers word them, so the app reads them with the code it reads the real ones with. The app
holds none of them.

- **Where the app asks.** With its developer switch for the map's test places on
  (`btcmap-fixture`, a debug build only), the app asks at `/btcmap` on the local backend's
  address in place of BTC Map (`app/btcmap/endpoints.ts`).
- **Who answers.** Here the virtual phone does (`app/story.ts`, `servers`). For an app on an
  emulator the story proxy does, on the same port it carries the backend's requests on. Behind
  `STORY_PROXY_PORT` this adapter's app is answered by the proxy too.
- **With the switch off** the app asks BTC Map itself, which no test here reaches: the map
  then shows no names and a search says it failed.

## What the driver takes from a phone and from Maestro

Each of these is here because a story passed or failed by chance without it.

- **At rest before a touch.** A tap, the Back key, a switch and a sleep wait until no request is
  unanswered and the screen reads the same twice running, as Maestro waits for the screen to
  stop changing. The Back key, and a swipe that names no element, also wait for what the app
  timed to happen within 750 ms of the last touch (a sheet the app opens, or closes, a moment
  after a tap): they go to whatever is on top, and nothing else says what that should be.
- **A tap is one instant.** The finger goes down and up with nothing in between, on the nearest
  thing around the element that takes a press. A finger held for a moment, as the testing
  library's is, loses its press when the app draws the element anew meanwhile, which an app
  asking its backend again and again does at any time: `settings-107` failed so by chance. On a
  phone it can happen too, to a row the app makes anew at every redraw.
- **A control says itself whether it is enabled**, not what is around it: a card that is
  disabled as a button leaves the rows in it as they are.
- **A drag goes to the nearest one that starts that way.** Of the drags around the element
  (react-native-gesture-handler), one that starts only up and down leaves a sideways swipe to
  the next.
- **The window on top takes the touch.** A `Modal`, a system dialog or a sheet is a window over
  the app's: while one is up it is the screen, and a swipe with no element named drags its
  sheet. On a stack, the screen on top is the screen (`RNSScreen`, and `RNSModalScreen` for a
  screen presented as a modal on an iPhone). A swipe across the screen starts in the middle of
  it, so a strip pinned along the top or bottom edge (a message that slid in, a bar) does not
  take it: read from the style (`position: absolute` with one of `top` and `bottom` and no
  height), since nothing is laid out, which is an estimate.
- **What counts as on the screen.** Android's test view includes elements hidden from screen
  readers, so only `display: none` hides there; an iPhone leaves out what is hidden from
  VoiceOver and what is beside a modal view. A fully transparent element is on neither, nor
  is a header react-native-screens is told to hide (`headerShown: false`), with all in it.
- **Which of several matches.** The innermost, then on Android one that is clickable, then the
  first in reading order. After a scroll to an element, a match in the same list more than
  about half a screen of texts away from it is taken to be off the screen: nothing is laid
  out here, so distance is counted in texts (`HALF_A_SCREEN`), which is an estimate.
- **Typing.** Keys go to the field that holds the keyboard and nowhere when none does; on
  Android a key with nothing in focus gives focus to the first focusable view. A field that
  selects its text on focus has it replaced by the first key.
- **Animations run in JavaScript**, so where they end reaches the element tree, and an animated
  style moves every view it is on. `import()` in the app's code loads on demand, as Metro
  builds it.

A failure's message ends with what the last tap pressed (`last tap: ...`): what took the press,
whether the screen was still changing, and whether the element was gone afterwards.

## Known gaps

- A tap takes no time here, so a press the app loses on a phone by drawing the element anew
  under the finger is not lost here, and no story shows it.
- `Keyboard.dismiss()` and `TextInput.clear()` are not simulated.
- Values of the real Remote Config console are assumed in `app/story.ts`
  (`nonCustodialEnabled`, `feedbackEmailAddress`); the rest are the app's shipped defaults.
- The plans are compiled for Android (`contract.platform` in `story-contract.config.mts`).
  As an iPhone, the driver reads two Android-only things the way an iPhone has them: the
  computer's address (`10.0.2.2` is `localhost` to a simulator), and Back, which Maestro
  leaves undone on an iPhone: here it is the screen's back button, else closing the sheet or
  dialog on top, else the swipe from the left edge. The rest of what differs is in the story
  tests themselves (`app/iphone.json`, above). No story has run on an iPhone simulator yet, so
  a pass here says how the app behaves as an iPhone, not that Maestro would find its way there.
