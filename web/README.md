# The app in a browser, for its stories

The app, unchanged, drawn by react-native-web on a page the size of a phone's screen (390 by 844),
so that the user stories run without a device: a flow takes seconds instead of about a minute, and
several run at once. It stands in for Android and is not a web version of the app: nobody gets it,
and a story that is about the phone itself still needs a phone.

## Running stories

```bash
make backend-up            # the local backend (docs/local-backend.md)
pnpm stories:fixtures      # the accounts the stories start in, and the story proxy; prints its URL
pnpm stories:web:serve     # builds the app and serves it; SKIP_BUILD=1 serves the last build
STORY_FIXTURES_URL=<url> pnpm stories:web --area receive
```

`--id send-013` runs one story, `--workers 8` more of them at once. The result is in
`user-stories/reports/run-web.json`, and for every red flow
`user-stories/reports/run-web-artifacts/` has a picture, the texts on screen and the browser's log.
The browser is the computer's Chrome. The options are in `@blinkbitcoin/story-contract`'s
`docs/web.md`, and this app's settings in the `web` section of
`user-stories/story-contract.config.mts`.

`pnpm stories:web` needs a story-contract that has `run --web`. Until the version `package.json`
pins does, run it from a checkout of shared-workflows:
`node <shared-workflows>/packages/story-contract/dist/cli/main.mjs run --web --config
user-stories/story-contract.config.mts`.

Text in the system font needs Android's own fonts in `web/fonts/` (not in git), from any running
emulator; without them it is drawn in another font, and the server says so:

```bash
for font in Roboto-Regular NotoColorEmoji NotoColorEmojiFlags; do
  adb pull "/system/fonts/$font.ttf" web/fonts/
done
```

## What is where

|                                 |                                                                                                                                               |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `build.mts`, `metro.config.mts` | the bundle: the app's own Metro settings, with the stand-ins                                                                                  |
| `stand-ins.mts`                 | which file stands in for which module, and who is told the app runs on Android                                                                |
| `phone/`                        | what a phone does and a page cannot: storage, keychain, clipboard, permissions, camera, wallet library, Firebase, and the hosts the app knows |
| `drawn/`                        | what is drawn by native code: the map, keyboard, blur, gradients, web views, the stack's header                                               |
| `page/`                         | the page itself, `react-native` as the app sees it, touches, and the style rules a browser needs                                              |
| `server.mts`                    | the page, the bundle, and the story proxy with the local backend behind it, all on one address                                                |

A native library the app starts to use needs a row in `stand-ins.mts`: the build stops at a module
it cannot bundle, and a call no stand-in answers fails by name (`strict` in `phone/phone.ts`).

`make check-stories-web` checks the types and runs the tests of what works without a page, at 100%
coverage. The files that draw (`drawn/`, most of `page/`) and the small stand-ins have no test of
their own: the stories are what proves them.

## What it reaches

Its own server, and nothing else: the run refuses every other host and lists it in
`run-web.json`.
The server passes the app's requests to the story proxy (`user-stories/adapter/network/proxy.mts`),
which has the local backend behind it and plays BTC Map. That is also how a story breaks the
network: what the proxy drops, the page loses its connection for. A fault breaks the network for
every page at once, so the stories with one run alone, after the rest
(`web.exclusive` in the config). `phone/outside.ts` sends there what the app asks of the staging
servers and of BTC Map. The non-custodial wallet is played
(`phone/wallet.ts`): a new, empty wallet with no key and no network, that can receive but not pay.

## What a green story does not say

- The map has no streets, the keyboard and the camera are drawings, and the system's own dialogs
  do not appear.
- Speed, memory, native crashes, notifications, NFC and a real wallet are not tested.
- The pictures are close to Android's, not the same: see them as a way to review a screen.

## When stories go red for no fault of theirs

- **`docker exec failed: [lncli] FAILED`** from the account fixture: the outside Lightning node has
  paid out its channel, after about 10 million sats of funded accounts. `make backend-down &&
  make backend-up` starts afresh; opening another channel from the outside node also does.
- **A quiz answer pays nothing**: the local backend's account that pays for quiz answers comes half
  made (not active, no login, no dollar wallet) and empty, so the custodial Learn stories that
  expect sats are red on a fresh backend, on a phone too.
- **Two runs on one backend** take each other's usernames: run one at a time.
