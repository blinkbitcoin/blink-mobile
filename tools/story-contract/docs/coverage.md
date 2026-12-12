# E2E coverage

What app code the stories reach, and what none does. A coverage run instruments the app's
files with istanbul, runs the story flows, and collects the counters the app keeps while
they run; only what the stories' own steps run counts. `story-contract coverage` then
writes istanbul's reports, the coverage of each story, and `e2e-gaps.md`: the files no
story's steps ran and the functions they never called, each shown with what Jest's coverage
and knip say of it and with the product owner's verdict on it.

Nothing of it is in any other build: the consumer turns it on in its Metro config for a
coverage run only.

## A coverage run

1. Start Metro with `STORY_COVERAGE=1` and reset its cache, so every file is transformed
   again with the instrumentation (`withStoryCoverage` below).
2. Start the fixture service with `story-contract fixtures --coverage`: it serves the
   fixtures as always, and collects what the app sends into `contract.coverage.raw`, which it
   clears first.
3. Run the flows with `story-contract run --coverage`: it passes `STORY_COVERAGE=1` to the
   flows, which makes each flow's story marker tell the service which story is running.
4. `story-contract coverage` merges what was collected and writes the reports.

## The consumer's side

`contract.coverage` in the consumer's config (paths relative to it, globs to `root`):

```ts
coverage: {
  root: '..', // the app's root; the globs and the report paths are relative to it
  include: ['app/**/*.{ts,tsx}'], // required: the files coverage counts
  exclude: ['**/*.spec.{ts,tsx}'], // optional: files left out of them
  storyScript: '../tools/story-contract/maestro/story-start.js', // required: the story marker
  raw: '.cache/coverage', // default: what the service collects; ignore it in git
  out: 'coverage-e2e', // default: the merged reports
  decisions: 'coverage-decisions.json', // default: the product owner's verdicts
  jest: '../coverage/coverage-final.json', // optional: Jest's coverage, to compare with
  knip: '.cache/knip.json', // optional: `knip --reporter json`, to compare with
},
```

Use the same scope as the unit tests' coverage, so the gap report compares file for file.

The Metro config, when `STORY_COVERAGE=1` only:

```ts
import { withStoryCoverage } from './tools/story-contract/src/runtime/metro.mts';
import stories from './user-stories/story-contract.config.mts';

export default process.env.STORY_COVERAGE === '1'
  ? withStoryCoverage(config, {
      config: stories,
      configDir: path.join(projectRoot, 'user-stories'),
      url: 'http://10.0.2.2:4010', // the fixture service, as the device reaches it
      main: path.join(projectRoot, 'index.tsx'), // the app's entry module
    })
  : config;
```

Load the helper only in that branch (with `require`, say) if the app's own type check should
not read the library's sources. It changes three things:

- **The Babel transformer** becomes the library's (`src/runtime/metro-transformer.mts`). It
  hands every file to the consumer's own transformer first, then instruments the files in
  scope with istanbul over the syntax tree that transformer gave back. After, not before: by
  then Reanimated's worklets plugin has turned each worklet's body into text the UI thread
  runs, so no counter lands in a worklet, where it would be a call the UI thread cannot make
  (instrumenting first crashes the app with "Tried to synchronously call a Remote
  Function"); the rest of the tree keeps the source's own lines and columns. The counters
  are kept on `globalThis` (Hermes evaluates no code from text, which istanbul's default
  lookup does). Its cache key holds the settings, so a coverage bundle never reuses a plain
  transform.
- **The app's entry module requires the coverage module first**
  (`runtime/coverage-entry.cjs`; the transformer adds the `require`, since React Native's CLI
  sets the modules run before the main one itself, whatever the config says). Every two
  seconds when anything ran, and when the app leaves the foreground, it sends its counters to
  `<url>/coverage`. A file's maps (where its statements, functions and branches are) are
  large and the same for every launch, so it sends them only when the service asks for them,
  which it does once per run.
- **The block list** lets the coverage module's folder past, where it keeps the library out
  of the bundle.

On an emulator, `10.0.2.2` is the host's loopback, where the fixture service listens.

## Setup and steps

A flow sets its story up before the story's own steps run: it launches the app, then runs
the fixtures and switches that bring the app into the story's state. A test takes shortcuts
there that no story is about: Blink logs in by handing the developer screen an access token,
then restarts the app, and flips rollout switches on that screen too. And every logged-in
story starts the app and draws Home before its first step. Counting all of that for every
story would show the developer screen as reached by all of them, and startup and Home as
reached by stories that never use them.

So only what a story's own steps run counts. Each flow marks its parts with the story
marker: `setup` right after the launch, `steps` once the fixtures and switches after it are
done, and `end` after the last step. The app's launches are sessions, each belonging to the
story that was running when it sent:

- **The starting state.** When the steps begin, the service waits for the app to send what
  its setup ran (up to three seconds; the flow waits on the answer), then keeps each of the
  story's sessions' counters as its starting state.
- **The steps.** A story's steps ran its sessions' counters less their starting state; a
  session that began during the steps (the story relaunched the app) counts whole, and one
  that never sent during them (the launch that logged in, before the restart) not at all.
  At the end the service waits the same way for what the last steps ran, before the next
  flow's launch ends the app.
- **Setup only.** What only a setup or a starting state ran is a gap like any other, marked
  "setup only", file or function. Code only the app's start runs, for instance, wants a
  `keep` verdict once; nothing a story does not reach looks covered.

`stories.json` gives each story what its steps ran (totals and files) and, apart, the files
only its setup and starting state ran.

## What `coverage` writes

| Path                                                 | Content                                                                                                                                                                                                                                    |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `<out>/index.html`, …                                | istanbul's html report of what the stories reached                                                                                                                                                                                         |
| `<out>/lcov.info`                                    | the same as lcov                                                                                                                                                                                                                           |
| `<out>/coverage-summary.json`, `coverage-final.json` | istanbul's json-summary and full json                                                                                                                                                                                                      |
| `<out>/stories.json`                                 | by story: what its own steps ran (totals and the files) and the files only its setup and starting state ran                                                                                                                                |
| `<reports>/e2e-gaps.md`                              | the totals; the files in scope no story's steps ran, and the functions of the files they ran that they never called, undecided first, with the verdict key, "setup only", Jest's coverage, knip's findings and the verdict; stale verdicts |

A file whose source changed during the run (Metro reloaded it) has more than one version; the
one that ran most counts, and the command names the file.

## Verdicts

`coverage-decisions.json` holds the product owner's verdict on each gap, keyed by the file, or
by the function's verdict key as e2e-gaps.md shows it: `file#name` for a function whose name
is its own in the file, else `file#name:<hash>` (`file#(anonymous):<hash>` for an unnamed
one), a hash of the function's own text. istanbul numbers unnamed functions in file order,
which any edit above them shifts; the hash does not move with the function, and a changed
function gets a new key, so the verdict on the old one shows as stale instead of landing on
another function:

```json
{
  "app/screens/old-banner.tsx": "delete",
  "app/screens/receive/nfc.tsx": "needs-story",
  "app/utils/crash.ts#reportFatal": "keep: only a crash reaches it",
  "app/screens/home.tsx#(anonymous):3fa1c2d9": "needs-story"
}
```

`needs-story`: a story should cover it; `delete`: dead code; `keep: <reason>`: kept for a
reason no story will show. A verdict on what is no longer a gap is listed as stale. Nothing
fails on a gap or a verdict: there is no threshold until a baseline exists.
