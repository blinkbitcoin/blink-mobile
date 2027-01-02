# Technology Stack

## Project: blink-mobile (BlinkApp)

**Generated:** 2025-12-12

## Core Technologies

| Category        | Technology   | Version | Purpose                                                                                                                                                                                                                                                                                                     |
| --------------- | ------------ | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Framework       | React Native | 0.88.1  | Cross-platform mobile development                                                                                                                                                                                                                                                                           |
| Language        | TypeScript   | 7.1.2   | Type-safe JavaScript: `typescript` and its `@typescript/native` alias (which shared-workflows pins) are the same 7.1 package. TypeScript 7 has no compiler API: `react-native.config.mjs` is plain JavaScript, and a pnpm patch makes typesafe-i18n import the base locale's source instead of compiling it |
| Runtime         | Node.js      | 26      | Build tooling and development                                                                                                                                                                                                                                                                               |
| Package Manager | pnpm         | 12      | Dependency management (`packageManager` in package.json; hoisted `node_modules` for React Native)                                                                                                                                                                                                           |

## Frontend Stack

### UI Framework

| Package                        | Version | Purpose                                                                                                                                                 |
| ------------------------------ | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| @rn-vui/themed                 | -       | Component library (RN Elements fork)                                                                                                                    |
| react-native-reanimated        | -       | Performant animations                                                                                                                                   |
| react-native-gesture-handler   | -       | Touch gestures (3.x): hooks (`usePanGesture`, `useTapGesture`) and `Pressable`; the `Gesture.*()` builders and its Touchable* components are deprecated |
| react-native-svg               | -       | Vector graphics                                                                                                                                         |
| react-native-safe-area-context | -       | Safe area handling                                                                                                                                      |
| victory-native                 | -       | Charts and data visualization                                                                                                                           |
| react-native-skia              | -       | 2D drawing (Skia) that victory-native draws its charts with; the unscoped package, formerly `@shopify/react-native-skia`                                |

### Navigation

| Package                       | Purpose                |
| ----------------------------- | ---------------------- |
| @react-navigation/native      | Navigation framework   |
| @react-navigation/stack       | Stack-based navigation |
| @react-navigation/bottom-tabs | Tab bar navigation     |

### State Management

| Package                                   | Purpose                                                                                                                                                                                                                                                                                                                                      |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| @apollo/client                            | GraphQL client with caching (4.x, configured to behave as 3.x did: `notifyOnNetworkStatusChange` off by default, generated hooks go through `app/graphql/apollo-react-hooks.ts` (lazy queries resolve with their error; a cache-and-network refetch shows `loading`), network failures marked by a link in `app/graphql/transport-error.ts`) |
| apollo3-cache-persist                     | Cache persistence (declares Apollo 3 only; `app/graphql/cache-persistence.spec.ts` proves it on 4)                                                                                                                                                                                                                                           |
| @react-native-async-storage/async-storage | Key-value storage                                                                                                                                                                                                                                                                                                                            |
| React Context                             | Local state management                                                                                                                                                                                                                                                                                                                       |

## Data Layer

### GraphQL

| Package        | Purpose                 |
| -------------- | ----------------------- |
| @apollo/client | GraphQL client          |
| graphql        | GraphQL language        |
| graphql-ws     | WebSocket subscriptions |
| graphql-tag    | GraphQL template tags   |

### Code Generation

| Package                                  | Purpose          |
| ---------------------------------------- | ---------------- |
| @graphql-codegen/cli                     | Type generation  |
| @graphql-codegen/typescript              | TypeScript types |
| @graphql-codegen/typescript-operations   | Operation types  |
| @graphql-codegen/typescript-react-apollo | React hooks      |

## Bitcoin/Lightning

| Package                    | Version | Purpose                                                                                 |
| -------------------------- | ------- | --------------------------------------------------------------------------------------- |
| @blinkbitcoin/blink-client | 1.1.0   | Blink payment destination parser and API client                                         |
| bitcoinjs-lib              | ^7.0.5  | Bitcoin primitives (the peer @blinkbitcoin/blink-client uses; bolt11 keeps its own 6.x) |
| bolt11                     | ~1.4.1  | Lightning invoice parsing                                                               |
| js-lnurl                   | 0.6.0   | LNURL protocol                                                                          |
| lnurl-pay                  | ^5.0.2  | LNURL payment requests                                                                  |
| @noble/hashes              | ^1.8.0  | Cryptographic hash utilities used by payment parsing                                    |
| @scure/base                | ^1.1.9  | Base encoding utilities used by payment parsing                                         |
| bip39                      | ^3.1.0  | Mnemonic phrases                                                                        |

## Native Capabilities

### Camera & QR

| Package                              | Purpose            |
| ------------------------------------ | ------------------ |
| react-native-camera-kit              | Camera access      |
| @nickadamson/react-native-qrcode-svg | QR code generation |

### Hardware

| Package                          | Purpose                                                                                        |
| -------------------------------- | ---------------------------------------------------------------------------------------------- |
| react-native-nfc-manager         | NFC support                                                                                    |
| react-native-fingerprint-scanner | Biometric auth                                                                                 |
| react-native-device-info         | Device information                                                                             |
| react-native-haptic-feedback     | Haptics, used only through `app/utils/haptics.ts` (lint-enforced, see [Haptics](./haptics.md)) |

### Storage & Security

| Package                                                         | Purpose                                                                                                                  |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| react-native-keychain                                           | Secure credential storage                                                                                                |
| @react-native-async-storage/async-storage                       | Persistent storage                                                                                                       |
| @react-native-clipboard/clipboard                               | Clipboard access                                                                                                         |
| @zxcvbn-ts/core + language-common, language-en, language-es-es | Offline strength estimate for cloud backup passwords (pure JS; the dictionaries load when the password screen opens) |

### Location & Maps

| Package                  | Purpose                                                             |
| ------------------------ | ------------------------------------------------------------------- |
| react-native-maps        | Map display                                                         |
| react-native-permissions | Permission management                                               |
| supercluster             | Clusters the ~29k BTC Map merchant pins (pure JS, no native module) |

### UI Effects

| Package                      | Version | Purpose                                 |
| ---------------------------- | ------- | --------------------------------------- |
| @react-native-community/blur | 4.4.1   | Native blur effects for iOS and Android |

## Firebase Services

| Package                              | Purpose            |
| ------------------------------------ | ------------------ |
| @react-native-firebase/app           | Firebase core      |
| @react-native-firebase/analytics     | Usage analytics    |
| @react-native-firebase/crashlytics   | Crash reporting    |
| @react-native-firebase/messaging     | Push notifications |
| @react-native-firebase/remote-config | Feature flags      |
| @react-native-firebase/app-check     | Device attestation |

## Internationalization

| Package                           | Purpose                |
| --------------------------------- | ---------------------- |
| typesafe-i18n                     | Type-safe translations |
| @formatjs/intl-relativetimeformat | Date formatting        |
| intl-pluralrules                  | Pluralization rules    |

**Supported Languages (29):**
af, ar, ca, cs, da, de, el, en, es, fr, hr, hu, hy, id, it, ja, lg, ms, nl, pt, qu, ro, sk, sr, sw, th, tr, vi, xh

## Testing

| Package                       | Purpose                                                                                                                                                                                                                                                     |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| jest 30                       | Test runner (TypeScript compiled by swc via `@swc/jest`, no type checking, except the price chart and victory-native, which go through Babel for Reanimated's worklets; React Native's Jest preset kept on Jest 30 by `overrides` in `pnpm-workspace.yaml`) |
| @testing-library/react-native | Component testing (14: `render`, `renderHook`, `fireEvent` and `act` are async and awaited; renders through `test-renderer`, host elements only)                                                                                                            |

## Build & Development

### Development Environment

| Tool      | Purpose                      |
| --------- | ---------------------------- |
| Nix Flake | Reproducible dev environment |
| Direnv    | Environment management       |
| Metro     | JavaScript bundler           |

### CI/CD

CI/CD runs on [blinkbitcoin/shared-workflows](https://github.com/blinkbitcoin/shared-workflows) via `.github/workflows/ci.yml`, `ci-security.yml`, `ci-codeql.yml`, `ci-dependency-age.yml`, and `ci-pr-title.yml`; the legacy Concourse pipeline, GitHub Actions workflows, and fastlane lanes have been removed.

| Tool           | Purpose                                                                          |
| -------------- | -------------------------------------------------------------------------------- |
| Docker Compose | The local backend: blink core's quickstart ([Local backend](./local-backend.md)) |

### Build Tools

| Tool                      | Purpose                                                                         |
| ------------------------- | ------------------------------------------------------------------------------- |
| Xcode 27.2 (iOS SDK 27.2) | iOS builds; the app supports iOS 27.0 and later, with the UIKit scene lifecycle |
| Android SDK 37            | Android builds: compile and target SDK 37, minimum SDK 26                       |
| JDK 17                    | Android compilation                                                             |
| CocoaPods                 | iOS dependency management                                                       |
| Gradle                    | Android build system                                                            |

## Development Scripts

```bash
# Start development
pnpm start          # Metro bundler
pnpm android        # Run on Android
pnpm ios            # Run on iOS

# Testing
pnpm test           # Unit tests

# Code quality
make check-code     # Types, lint, format, unused code, spelling
pnpm check:lint     # Biome + Oxlint
pnpm check:format   # Biome format
pnpm check:unused   # Knip
pnpm check:types    # TypeScript check

# Code generation
pnpm dev:codegen    # Generate GraphQL types
pnpm update-translations  # Update i18n

```

## Environment Configuration

### Development Environments

| Environment | GraphQL Endpoint     | Purpose     |
| ----------- | -------------------- | ----------- |
| Main        | api.blink.sv         | Production  |
| Staging     | api.staging.blink.sv | Testing     |
| Local       | localhost:<Metro+1>  | Development |
