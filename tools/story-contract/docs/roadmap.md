# Roadmap

1. **Import** (done): blink-stories → one `.feature` per story, the manifest, the source
   record, the upstream metadata and the screenshots.
2. **Resolve and compile** (done): the step DSL and a deterministic step resolver (Cucumber
   Expressions; ambiguity is an error), reviewed overrides pinned to a scenario hash, the
   requirement vocabulary, the app-string check, the Maestro emitter, compile-time mode and
   runtime mode's dry run, status and pending-step reports.
3. **Fixtures** (done): each variant's fixture runs once after the clean launch, with the
   steps' compatible requests of it folded in. The Maestro script posts each fixture to
   `story-contract fixtures`, which serves the consumer's handlers. The consumer's fixture
   flow then brings the app into the state the fixture made. See [fixtures.md](fixtures.md).
   - **Blink:** `account` makes a fresh custodial account on the local backend for every
     flow, by phone login. Through the admin API it can set the level (0 to 2); it can also
     set the username and fund the Bitcoin wallet over lightning. `account.yaml` then logs
     the app in by handing the developer screen the account's session token. `dev-switch`
     sets a rollout flag on the developer screen. Still to come: card (the local backend has
     no card service), contacts, API keys; non-custodial (Breez credentials); verified
     phone or email; backup state.
4. **Run loop** (runner done; the loop is ongoing): `story-contract run` runs the ready
   variants on a device through Maestro and reports each green or red (`run.json`). It runs
   device-only variants only when a physical device is attached; otherwise it skips them,
   warning before and after that they never count as green. Each red is then a step-library
   bug to fix, a story that conflicts with the app, or an app bug, the last two reported for
   people to decide.
5. **Coverage** (done): Metro started with `STORY_COVERAGE=1` instruments the files in
   scope with istanbul; the app sends its counters to `fixtures --coverage`; `run --coverage`
   has each flow say which story it is and where its setup ends, so a test's shortcuts (a
   developer-screen login) count for no story and each story counts what its own steps ran;
   `coverage` writes istanbul's reports, `stories.json` and `e2e-gaps.md`, beside Jest's
   coverage, knip's findings and the product owner's verdicts. See [coverage.md](coverage.md).
6. **LLM proposer** (done): `propose` sends the most frequent pending patterns, with the
   DSL, the step library, the app's strings, the stories and their screenshots, to a
   subscription CLI (Claude Code, Codex, Antigravity, Gemini, Kimi, Grok) or, as a last
   resort, the pay-per-token API; every proposal is type-checked and run through the step
   tester before it is written for review, and `accept` moves a reviewed one in. Off unless
   `--llm`, never in CI, never in `compile`; runtime mode may use it in the chain's LLM slot.
   See [llm.md](llm.md).
   - **App map** (done): the consumer's generated map of the app's screens (navigators,
     routes, titles, reach paths, landmarks, requirements), the `AppMap` port. Steps reach a
     screen with `navigateTo` instead of hand-written routes, an unknown screen leaves the
     step pending on the map's reason, and the proposer is shown the map, so it can plan
     navigation it could not before. See [steps.md](steps.md#reaching-screens-the-app-map).
     Blink's map has 142 screens, 39 with a path (34 derived from the source, 5 from its
     overlay). Its first proposer run (100 patterns, 10 requests) gave 28 valid proposals, 8
     of them through `navigateTo`; 10 were accepted, and 18 held back for inventing fixture
     parameters, which phase 3's fixture contract is to define.

   - **Namespaces and readiness** (done): scenarios split by a state the stories do not
     tag (Blink: the kind of account), classified by the consumer's rules, then a reviewed
     overlay the proposer's classify mode drafts; flows sit under their namespace, and an
     app map path can hold for some namespaces only. Reports and the proposer rank pending
     patterns by the scenarios they would complete. Pattern selectors (`textStartsWith`,
     `textMatches`) find labels the app composes.
     Blink: 7 rules classify 563 of 1,191 scenarios; the classify mode (9 requests)
     drafted 581 more, 28 corrected at review, and 47 stay unclassified. The first
     unlock-ordered proposer run (100 patterns, 10 requests) gave 32 valid proposals; 24
     were accepted and 8 held back for inventing fixture parameters, taking Blink from 6 to
     15 ready scenarios and from 28.1% to 29.2% of steps resolved.
   - **Namespace sets and variants** (done): no "any" namespace; a scenario is classified
     into a set of namespaces and runs as one variant per namespace, each with its own flow,
     resolution, requirements (the config's per-namespace `requires`), status and fixture
     request; a scenario counts at its worst variant. Stale reviewed entries hold a scenario
     for review instead of failing the compile.

   - **Refresh** (done): `refresh` runs import, verify, classify, compile and report in one
     command and writes `refresh.md`, what changed since the last import; with `--llm` it
     drafts namespaces and steps for the new and changed scenarios. See the
     [runbook](runbook.md).
   - **Background drafting** (done): `backgrounds` drafts the Background each story lacks,
     one for a story in one namespace and a `Rule:` per namespace for a story in several,
     each checked and written into its area file for upstream, and says what the drafts would
     unblock (cli.md, "Drafting Backgrounds"). Blink: 1,105 of 1,152 stories drafted (797 with
     one Background, 308 as Rules), none rejected; 47 hold an unclassified scenario. With the
     drafts in, 1,453 of 1,500 variants would stop being invalid: 12 ready, 1,426 pending,
     15 blocked.
7. **Review gate** (planned): in a pull-request workflow, stale or new classifications and
   overrides become a required review step on the pull request that brings in a refresh.
   Until then they only hold their scenarios at `needs-review` and are listed in
   `status.md` and `refresh.md`; nothing fails on them.

Phase 6 came before phases 3 to 5, at the user's request.

## Design selectors (SVG/Figma)

Design exports with a clean DOM (ids, classes, attributes) are a later input. Two extension
points are reserved now:

- the manifest's `design` field, `null` until a story is linked to a design export;
- the `designId` kind of `Selector` in the plan IR (`designId(…)` in the DSL), which the
  `SelectorStrategy` port resolves: the default strategy fails on it as not supported yet,
  and a future `SvgDesignSelectorStrategy` will map design-DOM ids and classes to on-screen
  targets.

## Run capture and replay player (planned)

- **Capture:** every E2E run saves a snapshot of each screen its navigation reaches, with a
  JSON metadata file per screen: story and scenario, step, route or screen name, visible
  texts and their boxes, the action that led there, and timing.
- **Network:** the run also records the app's network requests and responses (GraphQL
  operations, REST and LNURL calls), redacted of tokens and secrets, linked to the step and
  screen that made them, so backend calls can be illustrated.
- **Player:** a static HTML page replays any run visually. The user steps through, plays or
  scrubs it, seeing each screenshot beside its metadata and the network calls it made.
- **Graph:** the same page shows all captured flows as one directed graph, with screens as
  nodes and actions as edges, and lets the user select a single feature or story flow to
  follow on its own.

## Story-authoring skill (planned)

- An AI skill (e.g. a Claude Code skill) that helps product write or rewrite user stories in
  a controlled phrasing the step library already understands, so new stories map
  deterministically to steps and don't depend on the LLM proposer.
- It draws on the live step library, generated as a phrase catalog from the step
  definitions, and on the app's strings.
- It flags phrasings no step matches, and suggests the nearest existing phrasing or a new
  step to add.
- Its output is plain Gherkin, which is then sent upstream to blink-stories.
