# Blink Mobile - AI Agent Guidelines

## Documentation

Based on the PR's changed files, read relevant docs thoroughly:

| Document                       | When to Read                                                                                                                                                    |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| /docs/architecture.md          | Adding or moving files, changes to providers, navigation, state management, auth flow                                                                           |
| /docs/api-reference.md         | GraphQL queries/mutations, Apollo client changes                                                                                                                |
| /docs/source-tree-analysis.md  | New files, directory structure questions                                                                                                                        |
| /docs/technology-stack.md      | Dependency changes, build config, new packages                                                                                                                  |
| /docs/android-env-config-r8.md | Android build or R8/ProGuard config, new env vars, React Native / AGP upgrades: build a release APK and confirm config values survive (no CI gate for this yet) |
| /docs/pr-review.md             | Reviewing a PR, or authoring one (conventions, checklists, review standards)                                                                                    |

**Then read /docs/index.md** - it's the master index linking to additional docs (dev setup, E2E testing, i18n guide, etc.). Follow relevant references if they apply to the PR.

## Critical Rules (Always Apply)

- `app/graphql/generated.ts` and `generated-schema.ts` are AUTO-GENERATED - never modify manually. The backend schema they come from is the committed `app/graphql/schema.graphql`; refresh it only with `pnpm update-schema`
- Payment mutations must NOT have retry logic (handled specially in client.tsx)
- Sensitive data → react-native-keychain, not AsyncStorage
- All user-facing strings via typesafe-i18n
- Package manager is pnpm (never yarn or npm). The toolchain comes from the Nix flake; CI installs the same versions from `.mise.toml`
- Never edit `node_modules`. Fix a third-party package with `pnpm patch <pkg>@<version>` + `pnpm patch-commit`, never patch-package (see /docs/pr-review.md, "Native / dependencies")
- Run `make ci` before calling work done: it runs exactly the gates CI runs
- Place code by layer and account namespace (see "Code Organization" in /docs/architecture.md); new code must pass the layer lint; the files in `LAYERS_BASELINE` (`oxlint.config.mts`) are a shrink-only baseline: remove a file once it is fixed, never add one
