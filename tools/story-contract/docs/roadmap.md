# Roadmap

1. **Import** (done): blink-stories → one `.feature` per story, the manifest, the source
   record, the upstream metadata and the screenshots.
2. **Resolve and compile** (done): the step DSL and a deterministic step resolver (Cucumber
   Expressions; ambiguity is an error), reviewed overrides pinned to a scenario hash, the
   requirement vocabulary, the app-string check, the Maestro emitter, compile-time mode and
   runtime mode's dry run, status and pending-step reports.
3. **Fixtures** (planned): a fixture service seeding the local backend per flow.
4. **Run loop** (planned): area by area on an emulator; device-only scenarios are skipped
   loudly when no physical device is attached and never count as green.
5. **Coverage** (planned): istanbul-instrumented dev bundle, per-story attribution, a gap
   report.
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

Phases 3 to 5 are still planned; phase 6 came first, at the user's request.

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
