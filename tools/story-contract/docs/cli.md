# CLI

```
story-contract import --config <path> [--ref <ref>] [--check] [--skip-unavailable]
```

| Option               | Meaning                                                                |
| -------------------- | ---------------------------------------------------------------------- |
| `--config <path>`    | the consumer's config module, relative to the working directory        |
| `--ref <ref>`        | a branch, tag or sha to import instead of the config's `source.ref`    |
| `--check`            | re-derive everything and fail on any difference; writes nothing        |
| `--skip-unavailable` | warn and exit 0, instead of failing, when `gh` cannot reach the source |

Without `--ref`, `--check` re-derives the commit `source.json` pins, so it passes until
someone edits the output by hand; it also says when the config's ref has moved on.

Exit codes: 0 done or skipped, 1 failed (drift, a malformed story, an unreachable source),
2 misused.

## Consumer config

A module whose default export is plain data:

```ts
export default {
  source: {
    repo: 'blinkbitcoin/blink-stories', // read through gh
    path: 'docs/user_stories',
    ref: 'main', // default 'main'
    pages: ['structure.md'], // optional: top-level .md files that are not areas
  },
  outputDir: '.', // relative to the config module; default '.'
  shotsLimitBytes: 30_000_000, // copy the shots only below this; default 30 MB
};
```

## What an import writes

| Path                  | Content                                                                                                                              |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `<area>/<id>.feature` | one story: a generated-file header, tags, the prose as the Feature's description, the Gherkin verbatim                               |
| `index.json`          | the manifest: id, area, group, title, file, metadata, scenarios with their hashes, story hash, shots, no-shot reason, `design: null` |
| `source.json`         | repo, ref, sha, path, the files imported and the shots decision                                                                      |
| `glossary.md`         | verbatim                                                                                                                             |
| `upstream/*.json`     | `no_shots.json` and `decisions.json`, verbatim                                                                                       |
| `shots/*`             | the screenshots, when their total is under `shotsLimitBytes`; otherwise the manifest links them upstream                             |

Tags: `@id:<id> @area:<area>`, `@group:<slug>` under a `## Feature:` group, one tag per
metadata line (`_Target_` → `@target`, `_Alias: Old name_` → `@alias:old-name`),
`@shot:<id>` when it has screenshots, `@no-shot:<kind>` from `no_shots.json`.

The import owns only those paths: anything else in the directory (the config, later the
step library and reports) is never touched. Re-running it on the same commit changes nothing.

## The source format (blink-stories)

An area file holds `# Title`, optional `## Feature: <group>` sections and `## <area>-NNN:
Title` stories. A story has optional `_Key_` or `_Key: value_` lines, prose, and exactly
one gherkin fence with a `Feature:` line and one or more scenarios. A missing or second
fence, text after it, a heading of any other form, an id of another area and a duplicate
id all fail the import.

The screenshots are Git LFS objects, so the source makes a shallow `gh repo clone` at the
commit (git 2.49 or later, for `--revision`) rather than reading the contents API.
