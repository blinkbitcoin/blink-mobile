# @blinkbitcoin/story-contract

User stories as an executable contract. The library imports a product's user stories as
Gherkin, and, in later phases, resolves each scenario to a platform-neutral plan, emits or
runs it as an end-to-end flow, and reports which stories pass and which app code no story
reaches.

It is self-contained so it can move out of the app it sits in: its own package, lockfile,
lint, type check and tests. Nothing here imports app code, and the app's tooling does not
read this directory.

## Status

| Phase                                                        | State   |
| ------------------------------------------------------------ | ------- |
| 1. Skeleton, domain, ports, `import` and `verify`            | done    |
| 2. Step resolver, Maestro emitter, compile and runtime modes | planned |
| 3. Fixtures against the local backend                        | planned |
| 4. Run loop on an emulator                                   | planned |
| 5. End-to-end JS coverage and the gap report                 | planned |
| 6. LLM-assisted resolver, behind a flag                      | planned |

## Use

Node 26 runs the TypeScript sources directly (type stripping); nothing is built.

```sh
pnpm --dir tools/story-contract install
pnpm --dir tools/story-contract story-contract import --config ../../user-stories/story-contract.config.mts
pnpm --dir tools/story-contract story-contract import --config ../../user-stories/story-contract.config.mts --check
pnpm --dir tools/story-contract story-contract verify --config ../../user-stories/story-contract.config.mts
```

`import` reads the source with plain git over HTTPS, with the `gh` CLI as git's credential
helper only: `gh auth status` must pass, the account needs read access to the story
repository, and `git-lfs` must be installed for the screenshots. No GitHub API is called. `verify` is offline: it checks the
imported tree against its own index, and is what the app's `make ci` runs. See
[docs/cli.md](docs/cli.md), including "Adopting in CI".

## Develop

| Script           | What it runs                                                     |
| ---------------- | ---------------------------------------------------------------- |
| `pnpm test`      | unit and end-to-end tests, failing under 100% coverage of `src/` |
| `pnpm test:unit` | `test/unit` only                                                 |
| `pnpm test:e2e`  | `test/e2e`: the real CLI over fixture stories, with a fake `git` |
| `pnpm lint`      | Biome (format, lint, imports), then oxlint (complexity and size) |
| `pnpm typecheck` | `tsc` with `erasableSyntaxOnly`, so Node can strip every file    |
| `pnpm check`     | all of the above; the app's `make ci` runs it                    |

Parser goldens live in `test/fixtures/golden`; `UPDATE_GOLDEN=1 pnpm test:unit` rewrites
them for review.

## Docs

- [Architecture](docs/architecture.md): layers, ports and adapters, the rules lint enforces
- [CLI](docs/cli.md): commands, the consumer config, what an import writes
- [Modes](docs/modes.md): compile-time and runtime execution (planned)
- [Authoring an adapter](docs/adapters.md)
- [Roadmap](docs/roadmap.md), including design (SVG/Figma) selectors
