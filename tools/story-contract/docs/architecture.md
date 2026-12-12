# Architecture

Ports and adapters. The domain is pure; use-cases depend only on ports; adapters do the
I/O; the CLI picks adapters and wires them in one place (`src/cli/compose.mts`).

```
src/
  domain/    types and pure functions: Story, Scenario, hashes, tags, manifest, tree diff,
             the plan IR (Action, Selector), the Requirement vocabulary, Status, step
             definitions, overrides, flow names, the report model and readiness, the app
             map and navigation over it, namespaces, their classification and variants,
             stale and orphaned reviewed entries (review)
  ports/     interfaces only
  app/       use-cases: importStories, verifyStories, readStories, namespaceClassifier,
             resolvePlans,
             compileFlows, reportStatus, runRuntime, runProposals, estimateProposals,
             acceptProposal; the override, chain and LLM resolvers; provider selection,
             the answer cache and the ceiling
  adapters/  implementations of the ports
  cli/       argument parsing, config loading, composition, reporting
  dsl/       public: the step DSL a consumer's step library is written in
  testing/   public: helpers a consumer's step-library tests use
  runtime/   what runs in the consumer's bundler for a coverage run: the Metro config
             helper and the instrumenting transformer (coverage.md)
runtime/     (outside src) the coverage module the app of a coverage run sends its
             counters from, bundled by Metro as it is
```

## Layer rules

| Layer      | May import                           | I/O                                   |
| ---------- | ------------------------------------ | ------------------------------------- |
| `domain`   | `domain`                             | none (`node:crypto` for hashing only) |
| `ports`    | `domain`                             | none                                  |
| `app`      | `domain`, `ports`                    | none, only through ports              |
| `adapters` | `domain`, `ports`, packages, `node:` | yes                                   |
| `cli`      | everything above, `node:`            | yes                                   |
| `dsl`      | `domain`                             | none                                  |
| `testing`  | `domain`, `ports`, `adapters`, `dsl` | none                                  |
| `runtime`  | `domain`, packages, `node:`          | yes (inside the consumer's Metro)     |

`test/unit/architecture.test.mts` checks every import in `src/` against this table, and that
`process`, `console` and `globalThis` stay out of every layer but `adapters`, `cli` and
`runtime`.

## Ports

| Port               | Adapters                                                                                                                                                                                | Later (planned)             |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| `StorySource`      | `githubMarkdownSource`: blink-stories via git + `gh`                                                                                                                                    | a directory of `.feature`s  |
| `StoryParser`      | `markdownStoriesParser`: an area file → stories                                                                                                                                         |                             |
| `StoryWriter`      | `featureFileWriter`: a story → a `.feature` file                                                                                                                                        |                             |
| `FeatureParser`    | `gherkinParser`: Cucumber's official parser, step arguments included                                                                                                                    |                             |
| `StepResolver`     | `libraryStepResolver` (Cucumber Expressions); `overrideResolver`, `chainResolver` and `llmStepResolver` in `app/`                                                                       |                             |
| `LlmProposer`      | `cliLlmProposer` (one per row of `CLI_PROVIDERS`: claude, codex, agy, gemini, kimi, grok), `anthropicApiProposer` (the SDK); `cachedProposer` and `budgetedProposer` in `app/` wrap one |                             |
| `TypeChecker`      | `tscTypeChecker`: the library's TypeScript over generated files                                                                                                                         |                             |
| `ModuleLoader`     | the CLI's runtime, loading a module past the module cache                                                                                                                               |                             |
| `SelectorStrategy` | `defaultSelectorStrategy`: text and labels, prefixes and patterns as regular expressions; `designId` is unsupported                                                                     | `SvgDesignSelectorStrategy` |
| `StringCatalog`    | `i18nStringCatalog` (a translation tree, and its strings for the LLM's context), `openStringCatalog`                                                                                    |                             |
| `AppMap`           | `jsonAppMap` (the consumer's map, checked as it is read: navigation by screen name and namespace, the namespaces its paths name, and its text for the LLM's context), `emptyAppMap`     |                             |
| `Emitter`          | `maestroYamlEmitter`: plans → Maestro flows and their config.yaml                                                                                                                       |                             |
| `OverrideStore`    | `yamlOverrideStore`: `<id>--<scenario slug>.yaml` files                                                                                                                                 |                             |
| `Reporter`         | `jsonReporter` (status.json), `markdownReporter` (status.md, pending-steps.md)                                                                                                          |                             |
| `FileSystem`       | `nodeFileSystem`                                                                                                                                                                        |                             |
| `ProcessRunner`    | `nodeProcessRunner`: no shell, 127 if it cannot start, extra env, a working directory, stdin                                                                                            |                             |
| `Logger`           | `streamLogger`                                                                                                                                                                          |                             |
| `FixtureHandlers`  | the consumer's `contract.fixtures` module, served by `startFixtureServer` (HTTP, loopback) ([fixtures.md](fixtures.md))                                                                 |                             |
| `CoverageReporter` | `istanbulCoverageReporter` (html, lcov, json-summary, json); `markdownCoverageGaps` renders e2e-gaps.md ([coverage.md](coverage.md))                                                    |                             |

The run's ports (`FlowRunner`, `DeviceProbe`, `DevicePreparer`) are in [cli.md](cli.md)'s
`run`; the coverage service keeps what the app sends through `coverageStore` in `app/`, over
the `FileSystem` port.

The `@anthropic-ai/sdk` dependency is loaded only when the API provider is used, so no other
command pays for it.

## Import pipeline

`StorySource.fetch` → `StoryParser` per area file → duplicate-id check → per story: tags,
`StoryWriter.render`, `FeatureParser.parse` (the written file must read back with the same
tags and at least one scenario) → manifest and source record → tree diff against the files
the import owns → write, or under `--check` fail on any difference.

## Resolve and compile pipeline

`readStories` (index.json, then each feature through `FeatureParser`: its Feature line, tags
and scenarios, slugged) → `--area`/`--id` selection and its flow scope → overrides loaded
and each checked against a scenario → `namespaceClassifier` (the namespace overlay read and
checked, the app map's namespaces checked against the config; none for a consumer without)
→ `resolvePlans`: per scenario, its set of namespaces (overlay, then rules, then
unclassified), then one variant per namespace: `chainResolver` in that namespace (override,
then step library, then the LLM slot, which only `run --runtime --llm` fills; a stale
override stops it) → requirements (the steps' or the override's, the namespace's, plus the
consumer's `noShots` rules over upstream's no_shots.json) → status (`ready`, `device-only`,
`blocked`, `pending`, or `needs-review` for a stale reviewed entry) and an `ExecutionPlan`
starting with a clean launch, with its fixture request. Then one of:

- `compileFlows`: `Emitter.emit` over the plans → tree diff against the files the emitter
  owns inside the scope → write and delete, or under `--check` fail on any difference;
  `--strict` first fails on any pending scenario.
- `reportStatus`: one `StatusReport` (scenarios by area at their worst variant, variants by
  namespace, the scenarios whose variants differ, what needs review, rows per variant with
  every pending step, pending
  patterns, unknown texts, screens the map cannot reach, the scenarios closest to ready and
  the patterns ranked by what they would complete)
  → every `Reporter` → the same tree sync over the reporters' files.
- `runRuntime`: `Emitter.emit` into a scratch directory; a dry run stops there.

The library resolver matches each step (its keyword after `And`/`But` resolved) against every
definition of that keyword or none; two matches at the top priority fail naming both. A
builder answering null declines the step. A builder's context carries `navigateTo`, which
asks the `AppMap` for the path to a screen in the scenario's namespace: its actions and
requirements join the step's,
and when the map cannot tell, a declined step is pending on the map's reason
(`unknown-screen`) rather than as declined. The text and accessibility-label selectors a
step's actions use are looked up in the `StringCatalog`; a miss leaves the scenario pending.

## Propose pipeline

The resolve pipeline's outcomes → `pendingPatterns` (unmatched and declined steps by
pattern, ranked by the scenarios they would complete, or by frequency) → `planBatches` (the top N, ten a batch) → `selectProvider`
(each provider's sign-in check; the first subscription CLI, the API last) → the provider
behind `budgetedProposer` (the ceiling) behind `cachedProposer` (answers on disk) → per
batch: `batchRequest` (shared context first, then the patterns, stories and screenshots) →
`parseProposalOutput` → `checkSteps` (static check, `TypeChecker` rounds, `ModuleLoader` and
the step tester, each example in the namespace of a scenario it is pending in) and
`checkOverrides` → `proposed/` and `proposed/rejected/`. A dry run stops at
`estimateProposals`. With `--mode classify`: the unclassified scenarios' facts →
`planClassifyBatches` → per batch `classifyRequest` → `parseClassifyOutput` →
`checkClassifications` → a proposed overlay file beside the overlay (`estimateClassification`
for a dry run). `acceptProposal` moves one proposal into the live directory, or merges a
proposed overlay file into the overlay, and the CLI compiles. See [llm.md](llm.md).

## Refresh pipeline

The stories before, snapshotted (each scenario's hash and namespaces, `storySnapshots`) →
`importStories` → `verifyStories` → the resolve pipeline over every story → `compileFlows`
and `reportStatus` → when the import changed anything, `diffSnapshots` and `refreshReport`
into `refresh.md` (`markdown-refresh`) → with `--llm`, the classify and step proposers over
the added and changed scenarios' variants (`freshOutcomes`). With no upstream change every
step writes nothing.

## Verify pipeline

Offline, from the output directory alone: read the owned files → `index.json` → per entry,
`FeatureParser.parse` and compare tags (re-derived from the entry) and scenario names and
hashes → missing files, features the index does not list, ids listed twice → fail listing
every problem.

## Complexity

Lint fails on cyclomatic complexity over 8 (oxlint `complexity`), cognitive complexity
over 8 (Biome), nesting deeper than 3, more than 3 parameters, and functions over 40 lines.
Branching gives way to lookup tables (`ROLES`, `SHOT_LINKS`, `COMMANDS`, `EXIT_CODES`, the
emitter's action → commands table, `CATEGORY_STATUS`, `TARGETS`, `PENDING_REASONS`,
`CLI_PROVIDERS`, `MEDIA_TYPES`, `PRICES`).
