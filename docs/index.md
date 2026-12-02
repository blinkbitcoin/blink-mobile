# Blink Mobile Documentation

## Project Overview

| Property                    | Value                           |
| --------------------------- | ------------------------------- |
| **Name**                    | blink-mobile (BlinkApp)         |
| **Type**                    | React Native Mobile Application |
| **Platforms**               | iOS, Android                    |
| **Language**                | TypeScript                      |
| **Framework**               | React Native 0.76.9             |
| **Repository**              | blink-mobile                    |
| **Documentation Generated** | 2025-12-12                      |

## Quick Start

```bash
# Prerequisites: Nix with flakes, Direnv

# 1. Clone and enter directory
git clone git@github.com:GaloyMoney/blink-mobile.git
cd blink-mobile
direnv allow

# 2. Install dependencies
pnpm install

# 3. Start development
pnpm start           # Metro bundler (terminal 1)
pnpm android         # Android (terminal 2)
# or
pnpm ios             # iOS (terminal 2)
```

## Documentation Index

### Core Documentation

| Document                                          | Description                                         |
| ------------------------------------------------- | --------------------------------------------------- |
| [Architecture](./architecture.md)                 | System architecture, component hierarchy, data flow |
| [Technology Stack](./technology-stack.md)         | Complete list of technologies and dependencies      |
| [Source Tree Analysis](./source-tree-analysis.md) | Directory structure and code organization           |
| [API Reference](./api-reference.md)               | GraphQL API types, queries, and mutations           |

### Existing Documentation

| Document                                              | Description                                                                                      |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| [Development Setup](./dev.md)                         | Development environment setup guide                                                              |
| [PR Review Guide](./pr-review.md)                     | Review conventions, checklists, and enforced standards for pull requests                         |
| [E2E Testing](./e2e-testing.md)                       | E2E status: legacy suites removed, Maestro via shared-workflows pending                          |
| [Android env config & R8](./android-env-config-r8.md) | Verifying `react-native-config` values survive R8 in release builds                              |
| [CI migration QA](./CI_MIGRATION_QA.md)               | Device QA for the CI migration stack: behaviour changes, pinned suspected bugs, unreachable code |
| [README](../README.md)                                | Project overview and basic instructions                                                          |
| [Contributing](../CONTRIBUTING.MD)                    | Contribution guidelines                                                                          |

### Quick Reference

| Topic      | Location                                    |
| ---------- | ------------------------------------------- |
| i18n Guide | [app/i18n/README.md](../app/i18n/README.md) |

## Project Statistics

| Metric              | Count          |
| ------------------- | -------------- |
| Components          | 55 directories |
| Screens             | 30 directories |
| GraphQL Queries     | 192 hooks      |
| GraphQL Mutations   | 50 hooks       |
| Supported Languages | 28             |
| Unit Test Files     | 48             |
| Icon Assets         | 44 SVG files   |

## Key Entry Points

| File                                | Purpose                                                                    |
| ----------------------------------- | -------------------------------------------------------------------------- |
| `index.tsx`                         | React Native entry point                                                   |
| `app/app.tsx`                       | Root React component                                                       |
| `app/navigation/root-navigator.tsx` | Navigation structure                                                       |
| `app/graphql/client.tsx`            | Apollo Client setup                                                        |
| `app/graphql/generated.ts`          | Auto-generated GraphQL operations, hooks; re-exports `generated-schema.ts` |

## Architecture Overview

```
┌────────────────────────────────────────────────┐
│              React Native App                   │
├────────────────────────────────────────────────┤
│  UI: Screens + Components (React Navigation)   │
├────────────────────────────────────────────────┤
│  State: Apollo Client + React Context          │
├────────────────────────────────────────────────┤
│  Data: GraphQL (192 queries, 50 mutations)     │
├────────────────────────────────────────────────┤
│  Native: iOS (Swift/ObjC) + Android (Kotlin)   │
└────────────────────────────────────────────────┘
                      │
                      ▼
┌────────────────────────────────────────────────┐
│           Blink Backend (api.blink.sv)         │
│  - Authentication (Phone/Email/TOTP)           │
│  - Wallets (BTC + USD)                         │
│  - Lightning Network                           │
│  - On-Chain Bitcoin                            │
└────────────────────────────────────────────────┘
```

## Development Workflow

### Daily Development

```bash
pnpm start           # Start Metro bundler
pnpm android         # or pnpm ios
```

### Before Committing

```bash
make check-code      # Types, lint, format, unused code, spelling
pnpm test            # Unit tests
```

### GraphQL Schema Updates

```bash
pnpm dev:codegen     # Regenerate types
```

### Adding Translations

```bash
# Edit app/i18n/en/index.ts
pnpm update-translations
```

## CI/CD

CI runs on [blinkbitcoin/shared-workflows](https://github.com/blinkbitcoin/shared-workflows), pinned to one commit in `.github/workflows/*.yml` and in the `@blinkbitcoin/app-tooling` devDependency:

| Workflow          | Runs                | Jobs                                                                                                                                                                        |
| ----------------- | ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ci.yml`          | Push to `main`, PRs | `Checks / *` (`check.yml`): contract, types, lint, spell, generated files, audit, licenses, CI lint, secrets, commits. `Unit / Tests` (`test-unit.yml`): Jest with coverage |
| `ci-pr-title.yml` | PR title edits      | Conventional Commits on the title                                                                                                                                           |
| `ci-codeql.yml`   | Push, PRs, weekly   | CodeQL (informational, not a required check)                                                                                                                                |

`make ci` runs the same gates locally, each `check-<name>` target running the `check:<name>` script CI runs. `make check-contract` reports anything the workflows need from this repo. The toolchain CI installs is pinned in `.mise.toml`; locally the Nix flake provides the same versions (Node 24, pnpm 12 via corepack, Ruby 3.3, Java 17).

### Not adopted yet

| Area                        | What it needs                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| E2E                         | `.maestro/` flows + an `e2e-setup-script`/`e2e-teardown-script` hook (the `dev/` Tilt backend), then the `test-e2e.yml` job                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Releases                    | a root `Gemfile` + `fastlane/Fastfile` importing the shared store lanes (`ios:build`/`verify`, `android:build`/`verify`), store secrets, the `build-*` / `publish-*` callers                                                                                                                                                                                                                                                                                                                                                                                                       |
| `docs` and `unused` gates   | `check:docs` (the package's check-docs) and `check:unused` (knip), each with its cleanup                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Deterministic codegen       | `codegen.yml` reads the live staging schema, so `Checks / Generated` goes red when staging changes; generating from the committed `supergraph.graphql` would fix that                                                                                                                                                                                                                                                                                                                                                                                                              |
| Lockfile provenance         | `check-lockfile` (part of the template's `check:audit`) refuses the git-hosted `react-native-fingerprint-scanner`; replace it with a registry release first                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Git hooks                   | lefthook via `@blinkbitcoin/app-tooling`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Library upgrades            | Apollo Client is on 4. TypeScript is 7.1 (beta) alone: `typescript` and the `@typescript/native` alias shared-workflows pins resolve to the same package. TypeScript 7 has no compiler API, so typesafe-i18n is patched to import the base locale's source, and the React Native CLI config is plain JavaScript (`react-native.config.mjs`). Tests compile with swc. Move both to 7.1 stable when it ships. React Native is on 0.88.1 and Jest on 30. Every other dependency is on its latest release except those [held on purpose](./dependency-holds.md), each with its reason. |
| React Native 0.88 leftovers | iOS could move to the template's Swift `SceneDelegate` (it uses `RCTReactNativeFactory` from `AppDelegate.mm` today); the map's place sheet still uses gesture-handler's deprecated `Gesture.Pan()` builder, pending a device check (see the note in `place-sheet.tsx`)                                                                                                                                                                                                                                                                                                            |

## Backend Environments

| Environment | API                  | Use Case    |
| ----------- | -------------------- | ----------- |
| Production  | api.blink.sv         | Live app    |
| Staging     | api.staging.blink.sv | Testing     |
| Local       | localhost:4455       | Development |

## Key Features

- **Bitcoin Wallet**: Send/receive BTC via Lightning and on-chain
- **USD Wallet**: Stablesats dollar-denominated balance
- **Multi-Auth**: Phone, Email, TOTP, Telegram
- **Contacts**: Username-based payments
- **Merchant Map**: Find Bitcoin-accepting businesses
- **Educational Content**: Learn about Bitcoin (Earn section)
- **Multi-Language**: 28 supported languages
- **Push Notifications**: Transaction alerts

## External Resources

- [Blink Website](https://blink.sv)
- [Blink API Docs](https://dev.blink.sv)
- [Galoy GitHub](https://github.com/GaloyMoney)
- [Community Chat](https://chat.blink.sv)
