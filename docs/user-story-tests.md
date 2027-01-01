# User Story Tests

Every user story from [blink-stories](https://github.com/blinkbitcoin/blink-stories) that can run
without a person holding a phone is a test. A story is written once and can be played three ways,
each closer to a real phone and slower than the one before:

| Played with | What it is                                                                             | What it finds                                               | Command                 |
| ----------- | -------------------------------------------------------------------------------------- | ----------------------------------------------------------- | ----------------------- |
| Jest        | The app's real code on a simulated phone, as Android and as iPhone. No screen is drawn | The app does or says the wrong thing                        | `pnpm stories:jest`     |
| Browser     | The app drawn in a real browser, the size of a phone                                   | The app looks wrong, or something covers what a person taps | `pnpm stories:browser`  |
| Emulator    | The built Android app, driven by Maestro                                               | What only a real build shows                                | `pnpm stories:emulator` |

All three log in to the same local backend, Blink core's own ([Local Backend](./local-backend.md)),
and never reach staging or production.

## In CI

The `Stories` job of `.github/workflows/ci.yml` says how much of each runs on a pull request and
on `main`:

```yaml
jest: full # every story, as Android and as iPhone
browser: smoke # the short list
emulator: none # not at all
```

- Each is `none`, `smoke` or `full`. `smoke` is the short list, `contract.smoke` in
  `user-stories/story-contract.config.mts`: the screens people use most.
- The cheapest runs first, and the browser starts only when Jest passed. A red story
  makes the pull request red, and an internal release waits until `main` is green.
- The `Stories / Summary` check says in plain words which story failed, at which step, and the
  command that plays it here.
- To play more by hand, run **CI / Stories** (`ci-stories.yml`) from the Actions tab and pick the
  sizes. It only reports, and blocks nothing.

**The Breez key.** A non-custodial story plays the real Breez library on Breez's test network, which
needs a key: the repository secret `STORIES_BREEZ_API_KEY`, a development key and never the one the
released app has. Dependabot's pull requests read Dependabot's own secrets, so it is set there too.
Without the key those stories are skipped and the others run, with a warning on the run and in the
summary. That is every pull request from a fork, which is given no secret.
When Breez's test network is down the check is red and names it, so nobody looks for a bug.

## On your computer

```bash
make backend-up              # the local backend
pnpm stories:fixtures        # makes the accounts the stories start in; leave it running
pnpm stories:jest --id send-051 --phone ios
```

- `--id` plays one story, `--area send` one area, `--smoke` the short list; `--phone android` or
  `ios` one phone (Jest only).
- For the browser, also leave `pnpm stories:browser:serve` running: it builds the app and serves it.
- For the emulator, see [E2E Testing](./e2e-testing.md): it needs the debug build installed and Metro.
- The commands find this checkout's own ports. Play one run at a time against a backend: two take
  each other's usernames.
- Without `BREEZ_API_KEY` in the environment, `stories:jest` skips the stories that play the real
  Breez library, and warns.
- Jest plays as many stories at once as the computer's memory has room for, at most 8;
  `--workers 2` plays fewer.

## When a story fails

1. Play it here with the command the summary gives.
2. If the app is wrong, fix the app.
3. If the app changed on purpose, the story is out of date. Stories are changed in blink-stories and
   imported (`pnpm stories:import`, then `pnpm stories:compile`), never edited here.

More about each: [Jest](../user-stories/jest-data/README.md), [the browser](../web/README.md),
[the emulator](./e2e-testing.md).
