# Architecture

Ports and adapters. The domain is pure; use-cases depend only on ports; adapters do the
I/O; the CLI picks adapters and wires them in one place (`src/cli/compose.mts`).

```
src/
  domain/    types and pure functions: Story, Scenario, hashes, tags, manifest, tree diff,
             and the plan IR (Action, Selector, Requirement, Status) later phases use
  ports/     interfaces only
  app/       use-cases: importStories (planImport, owned-tree), verifyStories
  adapters/  implementations of the ports
  cli/       argument parsing, config loading, composition, reporting
```

## Layer rules

| Layer      | May import                           | I/O                                   |
| ---------- | ------------------------------------ | ------------------------------------- |
| `domain`   | `domain`                             | none (`node:crypto` for hashing only) |
| `ports`    | `domain`                             | none                                  |
| `app`      | `domain`, `ports`                    | none, only through ports              |
| `adapters` | `domain`, `ports`, packages, `node:` | yes                                   |
| `cli`      | everything above, `node:`            | yes                                   |

`test/unit/architecture.test.mts` checks every import in `src/` against this table, and that
`process`, `console` and `globalThis` stay out of `domain`, `ports` and `app`.

## Ports

| Port            | Adapter (phase 1)                                     | Later adapters (planned)        |
| --------------- | ----------------------------------------------------- | ------------------------------- |
| `StorySource`   | `githubMarkdownSource`: blink-stories via git + `gh`  | a directory of `.feature` files |
| `StoryParser`   | `markdownStoriesParser`: an area file → stories       |                                 |
| `StoryWriter`   | `featureFileWriter`: a story → a `.feature` file      |                                 |
| `FeatureParser` | `gherkinParser`: Cucumber's official parser           |                                 |
| `FileSystem`    | `nodeFileSystem`                                      |                                 |
| `ProcessRunner` | `nodeProcessRunner`: no shell, 127 if it cannot start |                                 |
| `Logger`        | `streamLogger`                                        |                                 |

Planned ports: `StepResolver`, `Emitter`, `Runner`, `DeviceProbe`, `FixtureProvider`,
`CoverageStore`, `Reporter`, `SelectorStrategy`, `Clock`.

## Import pipeline

`StorySource.fetch` → `StoryParser` per area file → duplicate-id check → per story: tags,
`StoryWriter.render`, `FeatureParser.parse` (the written file must read back with the same
tags and at least one scenario) → manifest and source record → tree diff against the files
the import owns → write, or under `--check` fail on any difference.

## Verify pipeline

Offline, from the output directory alone: read the owned files → `index.json` → per entry,
`FeatureParser.parse` and compare tags (re-derived from the entry) and scenario names and
hashes → missing files, features the index does not list, ids listed twice → fail listing
every problem.

## Complexity

Lint fails on cyclomatic complexity over 8 (oxlint `complexity`), cognitive complexity
over 8 (Biome), nesting deeper than 3, more than 3 parameters, and functions over 40 lines.
Branching gives way to lookup tables (`ROLES`, `SHOT_LINKS`, `COMMANDS`, `EXIT_CODES`).
