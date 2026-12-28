# Source Tree Analysis

## Project: blink-mobile (BlinkApp)

**Generated:** 2025-12-12
**Scan Level:** Exhaustive

## Directory Structure

```
blink-mobile/
├── app/                          # Main application source
│   ├── app.tsx                   # Root component with provider tree
│   ├── assets/                   # Static assets
│   │   ├── fonts/                # Custom fonts
│   │   ├── icons/                # 44 SVG icons
│   │   ├── icons-redesign/       # Redesigned icons
│   │   ├── images/               # Image assets
│   │   └── logo/                 # App logo variants
│   ├── btcmap/                   # BTC Map merchant data, and adding a place to it
│   ├── components/               # 55 reusable UI components
│   │   ├── actions/              # Action modals and providers
│   │   ├── amount-input/         # Amount input components
│   │   ├── atomic/               # Atomic design components
│   │   ├── balance-header/       # Balance display header
│   │   ├── circle/               # Circle/social components
│   │   ├── currency-keyboard/    # Custom currency input
│   │   ├── blink-theme-provider/ # Theme provider wrapper
│   │   ├── blink-toast/          # Toast notifications
│   │   ├── map-component/        # Map view, pins, clusters, place sheet
│   │   ├── notifications/        # Push notification handling
│   │   └── ...                   # 45+ more component dirs
│   ├── config/                   # App configuration
│   │   ├── appinfo.ts            # App metadata
│   │   ├── feature-flags-context.tsx  # Feature flag provider
│   │   ├── blink-instances.ts    # Backend environment configs
│   │   └── index.ts              # Config exports
│   ├── graphql/                  # GraphQL layer
│   │   ├── client.tsx            # Apollo Client setup
│   │   ├── cache.ts              # Cache configuration
│   │   ├── generated.ts          # Auto-generated operations and hooks (re-exports generated-schema.ts)
│   │   ├── generated-schema.ts   # Auto-generated schema types and resolvers
│   │   ├── generated.gql         # Generated GraphQL operations
│   │   ├── fragments.ts          # Shared GraphQL fragments
│   │   ├── local-schema.gql      # Client-side schema extensions
│   │   ├── is-authed-context.ts  # Auth state context
│   │   ├── network-error-context.ts  # Error handling context
│   │   └── ...                   # Utility files
│   ├── hooks/                    # Custom React hooks
│   │   ├── use-app-config.ts     # App configuration hook
│   │   ├── use-device-location.ts # Geolocation hook
│   │   ├── use-display-currency.ts # Currency display hook
│   │   ├── use-geetest-captcha.ts # Captcha integration
│   │   ├── use-logout.ts         # Logout functionality
│   │   ├── use-price-conversion.ts # Price conversion
│   │   └── ...                   # Additional hooks
│   ├── i18n/                     # Internationalization
│   │   ├── en/                   # English (base language)
│   │   ├── es/, fr/, de/, ...    # 29 language directories
│   │   ├── i18n-react.tsx        # React integration
│   │   ├── i18n-types.ts         # Type definitions
│   │   ├── mapping.ts            # Language mappings
│   │   └── raw-i18n/             # Raw translation files
│   ├── navigation/               # React Navigation setup
│   │   ├── root-navigator.tsx    # Main navigator with all routes
│   │   ├── stack-param-lists.ts  # Navigation type definitions
│   │   ├── app-state.tsx         # App state wrapper
│   │   └── navigation-container-wrapper.tsx
│   ├── rne-theme/                # React Native Elements theme
│   │   └── ...                   # Theme configuration
│   ├── screens/                  # 30 screen directories
│   │   ├── home-screen/          # Main dashboard
│   │   ├── send-bitcoin-screen/  # Send BTC/Lightning flow
│   │   ├── receive-bitcoin-screen/ # Receive BTC/Lightning
│   │   ├── authentication-screen/ # Login/auth screens
│   │   ├── settings-screen/      # App settings
│   │   ├── people-screen/        # Contacts/social
│   │   ├── map-screen/           # Merchant map
│   │   ├── earns-screen/         # Educational content
│   │   ├── transaction-history/  # Transaction list
│   │   └── ...                   # Additional screens
│   ├── self-custodial/           # Self-custodial wallet (Breez SDK Spark) domain, bridges, hooks
│   ├── store/                    # State management
│   │   └── persistent-state/     # Persistent local state
│   ├── types/                    # TypeScript type definitions
│   └── utils/                    # Utility functions
│       ├── haptics.ts            # The only way to fire a haptic (see haptics.md)
│       ├── locale-detector.ts    # Language detection
│       ├── storage.ts            # AsyncStorage wrapper
│       ├── testProps.ts          # testID helpers (for E2E tooling)
│       └── ...                   # Additional utilities
├── android/                      # Android native code
│   ├── app/                      # Android app module
│   │   ├── src/main/             # Main source
│   │   └── build.gradle          # App build config
│   └── gradle/                   # Gradle wrapper
├── ios/                          # iOS native code
│   ├── BlinkApp/                 # iOS app target
│   ├── BlinkApp.xcodeproj/       # Xcode project
│   ├── BlinkApp.xcworkspace/     # Xcode workspace
│   └── Pods/                     # CocoaPods dependencies
├── __tests__/                    # What tests share, and tests of no single module
│   ├── helpers/                  # Render and timing helpers
│   ├── support/                  # Shared GraphQL mocks
│   ├── i18n/                     # Locale parity and copy checks
│   ├── patches/                  # Tests of the pnpm patches
│   └── ...                       # Navigation, config and perf checks
├── __mocks__/                    # Jest mocks
├── .agents/                      # AI agent skills (blink-story-contract)
├── .github/                      # GitHub workflows (shared-workflows) and issue templates
├── .maestro/                     # Maestro E2E smoke flows (.maestro/flows/) and compiled story flows (.maestro/stories/)
├── dev/                          # Local regtest backend (Docker Compose) and E2E setup/teardown hooks
│   └── vendor/                   # Vendored backend quickstart definitions
├── docs/                         # Documentation (this folder)
├── patches/                      # pnpm patches (patchedDependencies)
├── scripts/                      # Build, lint, and metadata scripts (with *.test.mts)
├── user-stories/                 # Gherkin user stories and @blinkbitcoin/story-contract adapter (app-map, fixtures, steps)
├── utils/                        # Build utilities (with *.test.mts)
└── web/                          # The app in a browser, for its stories (web/README.md)
```

## Entry Points

| File                                | Purpose                                             |
| ----------------------------------- | --------------------------------------------------- |
| `index.tsx`                         | React Native entry point, registers `App` component |
| `app/app.tsx`                       | Root React component with provider tree             |
| `app/navigation/root-navigator.tsx` | Main navigation structure                           |

## Critical Directories

### `/app/graphql/` - API Layer

The GraphQL directory contains the entire data layer:

- `client.tsx`: Apollo Client setup with WebSocket, caching, auth
- `generated.ts` and `generated-schema.ts`: about 12,000 lines of auto-generated operations, hooks and schema types
- 192 queries, 50 mutations, 1 subscription

### `/app/screens/` - User Interface

30 screen directories organized by feature:

- Authentication flow (login, registration, PIN)
- Bitcoin operations (send, receive, convert)
- Social features (contacts, circles)
- Settings and configuration

### `/app/components/` - Reusable UI

55 component directories with shared UI elements:

- Input components (amount, currency, code)
- Display components (balance, transactions)
- Modal components (actions, confirmations)
- Navigation components (headers, tabs)

### `/app/i18n/` - Internationalization

28 supported languages with type-safe translations:

- English as base language
- Complete translations for major languages
- typesafe-i18n for compile-time safety

## Platform-Specific Code

### iOS (`/ios/`)

- Native module: `BlinkApp`
- Build system: CocoaPods + Xcode

### Android (`/android/`)

- Native module: `com.galoyapp`
- Build system: Gradle

## Test Structure

| Directory             | Type                                                                | Framework              |
| --------------------- | ------------------------------------------------------------------- | ---------------------- |
| `app/**/*.spec.ts(x)` | Unit tests, beside the module each tests                            | Jest + Testing Library |
| `__tests__/`          | Shared test helpers and fixtures, and the tests of no single module | Jest + Testing Library |

## `app/btcmap/` — merchant data for the map

The map screen's merchants come from [BTC Map](https://btcmap.org), the
community-maintained OpenStreetMap overlay of places that accept bitcoin.
Everything the app draws it reads from there. The one thing it sends back is a
proposal for a place that is missing; nothing in the app edits or verifies a
place that already exists.

| File                            | Role                                                                              |
| ------------------------------- | --------------------------------------------------------------------------------- |
| `config.ts`                     | Endpoints, page size, sync interval, cursor safety margins                        |
| `api.ts`                        | CDN snapshot, incremental `updated_since` sync, per-place details                 |
| `storage.ts`                    | The offline snapshot, chunked across AsyncStorage rows                            |
| `use-places.ts`                 | Cache-first place list, gated on the `btcMapPlacesEnabled` kill switch            |
| `use-place-details.ts`          | Per-place detail fetch, on tap                                                    |
| `use-place-names.ts`            | Names for the labels drawn under the pins, per settled viewport                   |
| `use-place-search.ts`           | Named places around the current view, for the search list                         |
| `search.ts`                     | Accent-folded name matching and nearest-first ranking                             |
| `categories.ts`                 | Icon → filter category buckets, and the filter itself                             |
| `submission.ts`                 | Shape and validation for a place someone is adding, plus how its coordinates read |
| `use-place-submission.ts`       | The `btcMapPlaceSubmit` mutation, retried under one `submissionId` per attempt    |
| `opening-hours.ts`              | Partial OSM `opening_hours` reader → open / closed / unknown                      |
| `verification.ts`               | Survey freshness and boost state                                                  |
| `icons.ts`, `urls.ts`, `geo.ts` | Marker glyph resolution, link shaping, distance                                   |

The place list (~29k rows, ~2.4 MB serialised) is seeded from the CDN snapshot
on a cold start and refreshed by an incremental API sync at most hourly. It is
held in AsyncStorage in 5k-place chunks because Android's SQLite CursorWindow
caps a single row at 2 MB. Details are fetched per place on tap — the API has no
batch endpoint, and the snapshot deliberately carries only coordinates and an
icon.
