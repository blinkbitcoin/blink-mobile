# CLI

```
story-contract import --config <path> [--ref <ref>] [--check] [--skip-unavailable]
story-contract verify --config <path>
```

`import` reads the source (network, git); `verify` reads only the output directory.

| Option               | Meaning                                                               |
| -------------------- | --------------------------------------------------------------------- |
| `--config <path>`    | the consumer's config module, relative to the working directory       |
| `--ref <ref>`        | a branch, tag or sha to import instead of the config's `source.ref`   |
| `--check`            | re-derive everything and fail on any difference; writes nothing       |
| `--skip-unavailable` | warn and exit 0, instead of failing, when git cannot reach the source |

Without `--ref`, `--check` re-derives the commit `source.json` pins, so it passes until
someone edits the output by hand; it also says when the config's ref has moved on.

`verify` checks the imported tree against its own `index.json`, offline: every feature
parses and carries the tags and scenarios (names and hashes) the index lists, `source.json`,
`glossary.md` and every feature and copied shot the index names are there, and no feature
is missing from it. It cannot tell whether upstream has moved on; `import --check` does.

Exit codes: 0 done or skipped, 1 failed (drift, an inconsistent tree, a malformed story, an
unreachable source), 2 misused.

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
