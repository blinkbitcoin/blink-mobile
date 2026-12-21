# Blink Mobile Documentation

## Project Overview

| Property                  | Value                           |
| ------------------------- | ------------------------------- |
| **Name**                  | blink-mobile (BlinkApp)         |
| **Type**                  | React Native Mobile Application |
| **Platforms**             | iOS, Android                    |
| **Language**              | TypeScript                      |
| **Framework**             | React Native 0.88.1             |
| **Repository**            | blink-mobile                    |
| **Documentation Updated** | 2026-12-22                      |

## Quick Start

```bash
# Prerequisites: Nix with flakes, Direnv

# 1. Clone and enter directory
git clone git@github.com:blinkbitcoin/blink-mobile.git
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

| Document                                                                        | Description                                                                                                                                                        |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [Development Setup](./dev.md)                                                   | Development environment setup guide                                                                                                                                |
| [Releasing](./releasing.md)                                                     | Internal, beta, and production store releases via shared-workflows (`cd-*.yml`) and Fastlane                                                                       |
| [PR Review Guide](./pr-review.md)                                               | Review conventions, checklists, and enforced standards for pull requests                                                                                           |
| [E2E Testing](./e2e-testing.md)                                                 | Maestro flows on Android against staging, through shared-workflows' test-e2e.yml                                                                                   |
| [Local Backend](./local-backend.md)                                             | Blink core's quickstart in Docker Compose, the app's `Local` instance; per-checkout ports                                                                          |
| [Android env config & R8](./android-env-config-r8.md)                           | Verifying `react-native-config` values survive R8 in release builds                                                                                                |
| [Firebase ad libraries on Android](./android-firebase-ad-libraries.md)          | Why the release build leaves out Firebase's ad libraries and how to re-audit that after a Firebase upgrade                                                         |
| [Self-Custodial Rollout](./self-custodial-rollout.md)                           | Release-gate checklist for promoting a self-custodial build                                                                                                        |
| [Self-Custodial Backend Independence](./self-custodial-backend-independence.md) | Phased plan for keeping self-custodial usable while Blink services are down                                                                                        |
| [Self-custodial wallet logs](./self-custodial-logs.md)                          | Where users download the Breez SDK log, what it contains, and how support reads it                                                                                 |
| [Self-custodial sends, rail by rail](./self-custodial-sends.md)                 | How each self-custodial send is built for the SDK on each rail, for both wallets: amount unit, token, conversion, fee policy, review's fee, the check at the slide |
| [CI migration QA](./CI_MIGRATION_QA.md)                                         | Device QA for the CI migration stack: behaviour changes, pinned suspected bugs, unreachable code                                                                   |
| [Universal busy-state screen](./universal-busy-state-screen.md)                 | Shared pending/error screen (`BusyStateScreen`): caller API, route options, lifecycle, design rulings                                                              |
| [Haptics](./haptics.md)                                                         | The `haptics` helper: intent vocabulary, per-platform feel and silent-mode rules, call sites, the import lint rule, how to add and test one                        |
| [README](../README.md)                                                          | Project overview and basic instructions                                                                                                                            |
| [Contributing](../CONTRIBUTING.md)                                              | Contribution guidelines                                                                                                                                            |

### Quick Reference

| Topic      | Location                                    |
| ---------- | ------------------------------------------- |
| i18n Guide | [app/i18n/README.md](../app/i18n/README.md) |

## Project Statistics

| Metric              | Count                          |
| ------------------- | ------------------------------ |
| Components          | 55 directories                 |
| Screens             | 30 directories                 |
| GraphQL Queries     | 192 hooks                      |
| GraphQL Mutations   | 50 hooks                       |
| Supported Languages | 29                             |
| Unit Test Suites    | 1,330                          |
| User Stories        | 1,158 (1,570 Maestro variants) |
| Icon Assets         | 44 SVG files                   |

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

| Workflow                            | Runs                      | Jobs                                                                                                                                                                                                                                                                                                                                                                                        |
| ----------------------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ci.yml`                            | Push to `main`, PRs       | `Checks / *` (`check.yml`): contract, types, lint (Biome + Oxlint), format, unused (Knip), spell, generated files (translations, GraphQL, the user stories and their compiled flows), audit, licenses, CI lint, secrets, commits. `Unit / Tests` (`test-unit.yml`): Jest with 95% coverage floor + script tests. `E2E` (`test-e2e.yml`): Maestro on Android against staging + local backend |
| `ci-security.yml`                   | Push to `main`, PRs       | `osv-scanner`, `semgrep`, `mobsfscan`, security policy verdict                                                                                                                                                                                                                                                                                                                              |
| `ci-dependency-age.yml`             | Push to `main`, PRs       | Supply-chain minimum release age check                                                                                                                                                                                                                                                                                                                                                      |
| `ci-pr-title.yml`                   | PR title edits            | Conventional Commits on the title                                                                                                                                                                                                                                                                                                                                                           |
| `ci-codeql.yml`                     | Push, PRs, weekly         | CodeQL (informational, not a required check)                                                                                                                                                                                                                                                                                                                                                |
| `cd-internal.yml`                   | Push to `main`, dispatch  | Build & verify signed iOS/Android artifacts (`fastlane ios/android build` + `verify`), upload to TestFlight Internal & Google Play Internal, publish `vX.Y.Z-build.N` GitHub pre-release                                                                                                                                                                                                    |
| `cd-release.yml`                    | Push to `main`, dispatch  | `release-please` PR & tag cutting + store-notes drafting, dispatches `cd-beta.yml`                                                                                                                                                                                                                                                                                                          |
| `cd-beta.yml` / `cd-beta-retry.yml` | Dispatch / `workflow_run` | Promote the verified internal binary to TestFlight external beta & Google Play beta                                                                                                                                                                                                                                                                                                         |
| `cd-production.yml`                 | Manual dispatch           | Promote soaked beta to App Store & Google Play production (staged rollout, halt, resume, complete) behind the `production` GitHub Environment reviewer                                                                                                                                                                                                                                      |

`make ci` runs the same gates locally, each `check-<name>` target running the `check:<name>` script CI runs. `make check-contract` reports anything the workflows need from this repo. The toolchain CI installs is pinned in `.mise.toml`; locally the Nix flake provides the same versions (Node 26, pnpm 12 via corepack, Ruby 3.3, Java 17).

### Not adopted yet

| Area                        | What it needs                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `docs` gate                 | `check:docs` (the package's check-docs) and its cleanup (`check:unused` via Knip is now live)                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Library upgrades            | Apollo Client is on 4. TypeScript is on 7.1.2 stable: `typescript` and the `@typescript/native` alias shared-workflows pins resolve to the same package. TypeScript 7 has no compiler API, so typesafe-i18n is patched to import the base locale's source, and the React Native CLI config is plain JavaScript (`react-native.config.mjs`). Tests compile with swc. React Native is on 0.88.1 and Jest on 30. Every other dependency is on its latest release except those [held on purpose](./dependency-holds.md), each with its reason. |
| React Native 0.88 leftovers | iOS could move to the template's Swift `SceneDelegate` (it uses `RCTReactNativeFactory` from `AppDelegate.mm` today); the map's place sheet still uses gesture-handler's deprecated `Gesture.Pan()` builder, pending a device check (see the note in `place-sheet.tsx`)                                                                                                                                                                                                                                                                    |

## Backend Environments

| Environment | API                  | Use Case    |
| ----------- | -------------------- | ----------- |
| Production  | api.blink.sv         | Live app    |
| Staging     | api.staging.blink.sv | Testing     |
| Local       | localhost:<Metro+1>  | Development |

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
- [Community (Telegram)](https://t.me/blinkbtc)
