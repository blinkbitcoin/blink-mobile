# CLI

```
story-contract import --config <path> [--ref <ref>] [--check] [--skip-unavailable]
story-contract verify --config <path>
story-contract compile --config <path> [--check] [--strict] [--area <area>] [--id <id>]
story-contract report --config <path> [--check]
story-contract run --config <path> --runtime --dry-run [--area <area>] [--id <id>] [--llm …]
story-contract propose --config <path> --llm [--mode steps|classify] [--top <n>]
                       [--order unlock|frequency] [--area <area>] [--dry-run]
                       [--provider <name>] [--max-cost <usd>] [--max-requests <n>]
story-contract accept --config <path> <proposal file>
story-contract refresh --config <path> [--ref <ref>] [--skip-unavailable] [--llm …]
story-contract fixtures --config <path> [--port <port>] [--coverage]
story-contract coverage --config <path>
story-contract backgrounds --config <path> [--area <area>] [--id <id>]
```

`backgrounds` drafts the Background a story lacks, for upstream: see "Drafting Backgrounds"
below. `fixtures` and `coverage` are in [fixtures.md](fixtures.md) and
[coverage.md](coverage.md).

`import` reads the source (network, git); `propose`, and `run` with `--llm`, ask an LLM;
every other command is offline; `refresh` imports, then works offline unless `--llm`.
`compile`, `report`, `run`, `propose`, `accept` and `refresh` need the config's `contract`
section. `refresh`, what to run when new stories arrive, is in
[the runbook](runbook.md). The LLM commands are in [llm.md](llm.md).

| Option               | Meaning                                                                                                                                  |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `--config <path>`    | the consumer's config module, relative to the working directory                                                                          |
| `--ref <ref>`        | a branch, tag or sha to import instead of the config's `source.ref`                                                                      |
| `--check`            | re-derive everything and fail on any difference; writes nothing                                                                          |
| `--skip-unavailable` | warn and exit 0, instead of failing, when git cannot reach the source                                                                    |
| `--strict`           | `compile`: fail when any scenario is pending                                                                                             |
| `--area <area>`      | `compile`, `run`: only the stories of one area                                                                                           |
| `--id <id>`          | `compile`, `run`: only one story                                                                                                         |
| `--runtime`          | `run`: runtime mode, nothing written to the repository                                                                                   |
| `--dry-run`          | `run`: resolve and emit into a scratch directory, but do not execute; `propose` (and `refresh --llm`): plan the batches, send nothing    |
| `--llm`              | `propose`, `run`, `refresh`: use an LLM (also `STORY_CONTRACT_LLM=1`); off by default, refused by `compile`                              |
| `--provider <name>`  | `auto` (default) or one provider: `claude`, `codex`, `agy`, `gemini`, `kimi`, `grok`, `anthropic-api`                                    |
| `--mode <mode>`      | `propose`: `steps` (default) or `classify`, the namespaces of the scenarios nothing classifies ([llm.md](llm.md#classifying-namespaces)) |
| `--top <n>`          | `propose`: the first n pending patterns (default 20), or with `--mode classify` the first n unclassified scenarios (default all)         |
| `--order <order>`    | `propose`: `unlock` (default: the patterns that would complete the most scenarios first) or `frequency`                                  |
| `--max-cost <usd>`   | the pay-per-token ceiling of a run (default 2)                                                                                           |
| `--max-requests <n>` | the requests a run may make, cached answers aside (default 10)                                                                           |

Without `--ref`, `--check` re-derives the commit `source.json` pins, so it passes until
someone edits the output by hand; it also says when the config's ref has moved on.

`verify` checks the imported tree against its own `index.json`, offline: every feature
parses and carries the tags and scenarios (names and hashes) the index lists, `source.json`,
`glossary.md` and every feature and copied shot the index names are there, and no feature
is missing from it. It cannot tell whether upstream has moved on; `import --check` does.

`compile` resolves every scenario (see [steps](steps.md)), once per namespace it runs in
([namespaces.md](namespaces.md)), and writes one flow per variant that has a plan, plus the
flows directory's config. A variant whose reviewed entry went stale needs review: it has no
flow, and the compile still succeeds and warns. It owns only what its emitter writes in
the flows directory (`config.yaml` and `<area>/*.yaml`): it deletes a flow no scenario
compiles to any more, and nothing else. With `--area` or `--id` it touches only that area's
or story's flows. `--check` writes nothing and fails when the directory differs from what it
would write: the contract `make ci` holds.

`report` always covers every story; it writes the reporters' files into the reports
directory and leaves anything else there alone.

`run` runs the variants that can run on a device, through the Maestro CLI. It runs the ready
variants, and the device-only ones too when `adb` lists a physical device. It skips the
device-only ones otherwise, warning before and after the run that they never count as green.

- **Which flows:** by default the committed flows, each first checked against what compile
  writes (a stale one fails: compile first). With `--runtime`, flows freshly emitted into a
  scratch directory; `--runtime --dry-run` stops before the device.
- **How:** one `maestro test`, with `contract.run`'s `env` and `passEnv` as `-e` variables,
  on `--device` (or `ANDROID_SERIAL`). Its JUnit report gives each flow's verdict.
- **Reliability:** Android animations are off for the run and restored after it. A flow
  waits for the screen to settle before a scroll and before checking that something is
  absent. A flow the device or Maestro's driver failed (offline, not found, the driver gone;
  read from the report and each flow's `maestro.log`, which says what the report often calls
  "Unknown error") runs once more. A failed assertion never runs again.
- **Evidence:** what each red flow left (its screenshots, Maestro's log and commands) is
  kept in `<reports>/run-artifacts/<variant>/`, which each run empties first; the red line
  names it.
- **Flakes:** `<reports>/run-history.json` keeps each variant's last 20 runs, by commit and
  flow. A variant that passed and failed with the same flow at the same commit is reported
  as flaky, with its last failure. Runs from a working tree with changes are kept but never
  judged.
- **Output:** a summary line, each red variant with its failure, a warning for each text a
  flow matched only in another case than the story's ([steps.md](steps.md)), and
  `<reports>/run.json` (`formatVersion: 1`: each variant's `id`, `status` `green` or `red`,
  `reason`, `retried`, `artifacts`, `warnings`; `flaky`; `deviceSkipped`; `held`, the counts
  not run). Any red exits 1; a warning does not.

Exit codes: 0 done or skipped, 1 failed (drift, an inconsistent tree, a malformed story, an
unreachable source, an ambiguous step, a pending variant under `--strict`, a red flow), 2
misused. A
stale override or overlay entry, or one for no scenario, never fails: it is listed for
review.

## Consumer config

A module whose default export is plain data:

```ts
export default {
  source: {
    repo: 'blinkbitcoin/blink-stories', // cloned from GitHub over HTTPS
    path: 'docs/user_stories',
    ref: 'main', // default 'main'
    pages: ['structure.md'], // optional: top-level .md files that are not areas
  },
  outputDir: '.', // relative to the config module; default '.'
  shotsLimitBytes: 30_000_000, // copy the shots only below this; default 30 MB
  contract: {
    // what compile, report and run need; paths relative to the config module
    flows: '../.maestro/stories', // required: the directory compile writes flows into
    platform: 'android', // default; a `platform:<other>` requirement blocks a scenario
    steps: 'adapter/steps', // default: the step modules (tests in it are skipped)
    strings: '../app/i18n/en/index.ts', // optional: the app's strings, to check quoted text
    appMap: 'adapter/app-map.mts', // optional: a module default-exporting the app map (steps.md)
    overrides: 'overrides', // default
    reports: 'reports', // default
    fixtureScript: 'adapter/fixtures/run-fixture.js', // default: what runFixture runs;
    // the library's own is ../tools/story-contract/maestro/run-fixture.js (fixtures.md)
    // optional: backends and credentials the setup the flows run against has, so a variant
    // needing them is ready, not blocked; said, not sensed, so every machine compiles alike
    available: ['credentials:breez'],
    fixtures: 'adapter/fixtures/index.mts', // optional: what `fixtures` serves
    // optional: what each fixture makes and the parameters it takes, as
    // { account: { description, params: { kind: '…' } } }: what `propose` tells the model
    // and holds its proposals to (llm.md)
    fixtureCatalog: 'adapter/fixtures/catalog.mts',
    // optional: step patterns a reviewer declined, { "<pattern>": "<why>" }, written as
    // pending-steps.md prints them; propose leaves them out (llm.md)
    declinedPatterns: 'adapter/steps/declined.json',
    fixtureFlows: { account: 'adapter/fixtures/account.yaml' }, // optional: run after a fixture
    // optional: how `run` runs the flows. env goes to every flow as `-e NAME=value`; passEnv
    // names variables taken from the environment the same way, each required.
    run: { command: 'maestro', env: { APP_ID: 'com.example' }, passEnv: ['STORY_FIXTURES_URL'] },
    // optional: what a story's Background must be. required: a story without one is invalid;
    // setsNamespace: so is one whose Background has no Given a namespaces rule's `given`
    // recognises (the story says the kind of account it plays in). Invalid scenarios get no
    // flow and are listed in status.md until the story is fixed upstream.
    background: {
      required: true,
      setsNamespace: true,
      // optional: the Given `backgrounds` drafts each namespace's Background with: text that
      // namespace's own `given` rule recognises (checked), and the step library resolves
      givens: { custodial: 'I am logged in to a custodial account' },
    },
    // optional: E2E coverage, what it counts and where its reports go (coverage.md)
    coverage: {
      root: '..',
      include: ['app/**/*.{ts,tsx}'],
      storyScript: '../tools/story-contract/maestro/story-start.js',
    },
    // what upstream's no_shots.json reasons say a story needs (any case, substring)
    noShots: [{ match: 'BREEZ_API_KEY', requires: 'credentials:breez' }],
    // optional: split the scenarios by a state the stories do not tag (namespaces.md)
    namespaces: {
      tag: 'account',
      values: { custodial: 'A hosted account …', 'logged-out': 'No account yet …' },
      requires: { custodial: ['backend:accounts'] }, // optional: what each variant there needs
      overrides: 'adapter/namespaces.overrides.json',
      rules: [{ namespaces: ['custodial'], given: /(?<!non-)custodial account/i }],
    },
    // the LLM proposer (llm.md)
    llmProviders: ['claude', 'codex', 'agy', 'gemini', 'kimi', 'grok'], // default: auto's order
    llmCache: '.cache/llm', // default: answers by request hash; ignore it in git
    format: ['pnpm', 'exec', 'biome', 'format', '--write'], // optional: accept formats with it
  },
};
```

## What an import writes

| Path                  | Content                                                                                                                                                                    |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `<area>/<id>.feature` | one story: a header naming the repo and file (no commit, so a re-import rewrites only changed stories), tags, the prose as the Feature's description, the Gherkin verbatim |
| `index.json`          | the manifest: id, area, group, title, file, metadata, scenarios with their hashes, story hash, shots, no-shot reason, `design: null`                                       |
| `source.json`         | repo, ref, sha, path, the files imported and the shots decision                                                                                                            |
| `glossary.md`         | verbatim                                                                                                                                                                   |
| `upstream/*.json`     | `no_shots.json` and `decisions.json`, verbatim                                                                                                                             |
| `shots/*`             | the screenshots, when their total is under `shotsLimitBytes`; otherwise the manifest links them upstream                                                                   |

Tags: `@id:<id> @area:<area>`, `@group:<slug>` under a `## Feature:` group, one tag per
metadata line (`_Target_` → `@target`, `_Alias: Old name_` → `@alias:old-name`),
`@shot:<id>` when it has screenshots, `@no-shot:<kind>` from `no_shots.json`.

The import owns only those paths: anything else in the directory (the config, later the
step library and reports) is never touched. Re-running it on the same commit changes nothing.

## How a feature is read

Scenarios are read as Cucumber runs them, and nothing of one is left out:

- **Background:** each scenario starts with the feature's Background steps, then its Rule's
  for a scenario inside a Rule, then its own. The Background is part of the scenario's hash,
  so changing it holds reviewed entries for review like any other change.
- **Scenario Outline:** each Examples row becomes its own scenario. Its `<placeholders>` are
  filled in its name, steps, doc strings and tables, and its name ends with the row
  (`Pay 10 (amount 10, to alice)`).
- **What fails:** an outline without Examples, Examples without a header row, or a
  placeholder no column fills fail the feature (`invalid-feature`). None of these is skipped.

## What a compile and a report write

| Path                               | Content                                                                                                                                                                                                                                                                                              |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `<flows>/config.yaml`              | the Maestro workspace config: every flow under the area (or namespace and area) folders                                                                                                                                                                                                              |
| `<flows>/<area>/<id>--<slug>.yaml` | one flow per scenario with a plan: `appId: ${APP_ID}`, tags `story`, the area, the id, and `device` when it needs a physical device; with namespaces, `<flows>/<namespace>/<area>/…` and a `<tag>:<namespace>` tag too ([namespaces.md](namespaces.md))                                              |
| `<reports>/status.md`              | scenario counts by area and status (each scenario at its worst variant); with namespaces, variants by namespace and by area per namespace, what classified them, the scenarios whose variants differ, and what needs review; then the invalid, needs-review, device-only, blocked and ready variants |
| `<reports>/pending-steps.md`       | the scenarios closest to ready (one, two and three steps away, grouped by what they miss) and the patterns that would complete the most; then unresolved steps grouped by pattern (quoted text as "X"), most frequent first; text not in the app; screens the app map cannot reach                   |
| `<reports>/status.json`            | `formatVersion: 2`: the scenario and variant counts, `sameBehaviour`, `classification`, `review`, and one row per variant (`id`, `kind`, `status`, `reasons`: every step that holds a pending one back, `fixture`, `stale`), for tools                                                               |
| `<reports>/refresh.md`             | written by `refresh` alone, when the import changed something: stories and scenarios added, changed and removed by area and namespace, what needs review, and the new scenarios no rule classifies ([runbook.md](runbook.md))                                                                        |

A flow's slug is its scenario name slugified (`scenario-<n>` for a name with no letters); two
scenarios of a story with the same slug fail the compile. A flow runs the fixture script with
`FIXTURE` (the fixture's name) and `FIXTURE_PARAMS` (its parameters as JSON) in its env,
then the fixture's flow if `fixtureFlows` names one. `story-contract fixtures` serves the
consumer's fixtures to them ([fixtures.md](fixtures.md)). With `contract.coverage`, a flow
also runs the story marker with `STORY` (the flow's name) and `PHASE`: `setup` right after
its launch, `steps` once the fixtures and switches after it are done; it does nothing unless
the run collects coverage ([coverage.md](coverage.md)).

## Drafting Backgrounds

`backgrounds` drafts the Background each story without a valid one lacks, with its
namespace's Given (`contract.background.givens`), into its area file as the source has it at
the imported commit (`source.json`; network, git):

- **One namespace.** A story whose scenarios all run in one namespace gets one Background.
- **Several.** A story whose scenarios run in more than one gets a `Rule:` per namespace,
  each with its own Background, and its scenarios under the Rules of the namespaces they run
  in; one that runs in two is under both, its name saying which (`Empty (custodial)`), since
  a story's scenario names must differ.
- **Checked.** Every draft is parsed with the story; each scenario must pass the Background
  rules; and, resolved as an import would read it, each scenario of a Rule must run in that
  Rule's namespace (its own Given could put it in another). A story that already has Rules,
  or an outline whose rows run in different namespaces or that has no rows, is not drafted
  either. Each is rejected, with why.
- **Written.** The drafted area files go to `<outputDir>/.cache/backgrounds/`, under their
  names in the source, for the stories' author to review and take upstream; the next import
  brings them in. Nothing upstream changes.
- **Reported.** `<reports>/backgrounds.md` counts the stories by what was done; gives the
  variants by status now and as an import with the drafts in would resolve them; lists the
  drafted stories by Given and those drafted as Rules; and lists what is left to the author:
  stories with an unclassified scenario, namespaces with no Given configured, and the
  rejected drafts.

## The source format (blink-stories)

An area file holds `# Title`, optional `## Feature: <group>` sections and `## <area>-NNN:
Title` stories. A story has optional `_Key_` or `_Key: value_` lines, prose, and exactly
one gherkin fence with a `Feature:` line and one or more scenarios. A missing or second
fence, text after it, a heading of any other form, an id of another area and a duplicate
id all fail the import.

The screenshots are Git LFS objects, so the source clones rather than reading the contents
API, and uses plain git over HTTPS with no GitHub API call at all (`gh repo clone` asks
GraphQL first, and fails whenever that is rate limited):

- **Credentials:** every git call runs with `-c credential.helper= -c
  'credential.helper=!gh auth git-credential'`, so the `gh` sign-in is the only credential,
  and with `GIT_TERMINAL_PROMPT=0`, so a missing one fails instead of prompting.
- **Availability:** `git ls-remote --exit-code <url> HEAD`, then `git lfs version`.
- **Resolve:** `git ls-remote <url> <ref> <ref>^{}`, preferring the commit an annotated tag
  points at, then the tag, then the branch; a 40-hex sha is taken as it is.
- **Fetch:** a shallow `git clone --depth 1 --revision <sha>` (git 2.49 or later) with LFS
  smudging off, then `git lfs pull` in the checkout with the same credential helper.

Every top-level `.md` file other than `glossary.md` and the configured `pages` is an area.
Blink's source has 13 today: account, card, convert, earn, home, map, onboarding, people,
receive, security, send, settings and transactions.

## Adopting in CI

The library is not part of the app's install, so a CI job that runs it needs two steps of
its own; the shared workflows do neither yet.

- **Install:** `pnpm --dir tools/story-contract install --frozen-lockfile` (or
  `make setup-stories`) before `make check-stories`. The library's `pnpm-workspace.yaml`
  holds its own `minimumReleaseAge`, so the same release cooldown applies.
- **Audit:** `pnpm --dir tools/story-contract audit --audit-level=high`; the app's
  `check:audit` reads only the app's lockfile.
- **Upstream drift:** `make check-stories-import` needs the network, `git-lfs`, and `gh`
  signed in with read access to the story repository, so it belongs in a scheduled or manual
  job, not in `make ci`. It skips with a warning when git cannot reach the repository.
