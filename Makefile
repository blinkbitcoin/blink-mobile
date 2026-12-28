# The shell scripts check-ci's shellcheck reads (the shared default is scripts/).
SHELLCHECK_PATHS := scripts dev/bin user-stories/adapter

# The family's shared targets: setup, every check CI runs, the security scanners,
# the test targets and `make help`. The app's own targets follow.
include node_modules/@blinkbitcoin/app-tooling/sync/app.mk

# app-tooling:start - the gates CI runs for this app, from the contract and its
# callers. sync-tooling rewrites these lines on every run.
check-code: check-types check-lint check-format check-unused check-spell ## The fast gates CI runs: types, lint, format, unused, spell
check: check-code check-licenses check-audit check-ci check-secrets check-generated ## Every static gate the check workflow runs
ci: check test-coverage test-scripts ## Everything CI runs except E2E
.PHONY: check-code check ci
# app-tooling:end

# ---------- This app ----------

codegen: ## Regenerate the GraphQL types and the translations
	pnpm dev:codegen
	pnpm update-translations

reset-ios: ## Clear the caches (Metro, Pods, all of Xcode's DerivedData), reinstall and run iOS
	pnpm cache:clear
	pnpm install
	pnpm ios

test-e2e-android: ## Maestro flows on a running emulator, with the debug build installed and Metro up (docs/e2e-testing.md)
	pnpm test:e2e:android

start: ## Start Metro
	pnpm start

backend-up: ## Start the local backend: blink core's quickstart on regtest, the app's Local instance (docs/local-backend.md)
	bash dev/bin/backend.sh up

backend-down: ## Stop the local backend and delete its data
	bash dev/bin/backend.sh down

backend-lock: ## Pin the local backend's images by digest in dev/docker-compose.lock.yml (new ones only; REFRESH=1 re-resolves every tag)
	bash dev/bin/backend.sh lock

backend-update: ## Vendor another core release for the local backend, then re-lock: make backend-update REF=<tag>
	bash dev/bin/backend.sh update

emulator: ## Boot the Pixel_API_36 emulator with wiped data
	emulator -avd Pixel_API_36 -gpu swiftshader -wipe-data -no-boot-anim

# ---------- User stories (@blinkbitcoin/story-contract, user-stories/) ----------


check-stories: check-stories-verify check-stories-steps check-stories-scripts check-stories-app-map check-stories-compile check-stories-data-adapter check-stories-web ## Validate user-stories/, the adapters' tests (100% coverage), app-map, the compiled stories, and the web build's own code (offline)

check-stories-verify: ## Every story in user-stories/ parses and matches index.json; nothing missing or stray (offline)
	pnpm exec story-contract verify --config user-stories/story-contract.config.mts

check-stories-steps: ## Blink's step library (user-stories/adapter): types, then its node:test suite at 100% coverage
	pnpm exec tsc -p user-stories
	node --test --experimental-test-coverage \
		--test-coverage-include='user-stories/adapter/**/*.mts' --test-coverage-exclude='user-stories/adapter/**/*.test.mts' \
		--test-coverage-exclude='user-stories/adapter/steps/proposed/**' \
		--test-coverage-lines=100 --test-coverage-branches=100 --test-coverage-functions=100 \
		'user-stories/adapter/**/*.test.mts'

check-stories-scripts: ## The scripts under dev/bin against fake tools, on every bash installed (offline)
	node --test 'dev/bin/*.test.mts'

check-stories-app-map: ## user-stories/adapter/app-map.json is what the app's navigators, screens and the overlay give (offline)
	node user-stories/adapter/app-map/main.mts --check

check-stories-compile: ## .maestro/stories and user-stories/jest-data/stories are exactly what the step library compiles the stories to (offline)
	pnpm stories:compile --check

check-stories-data-adapter: ## Blink's part of the Jest stories (user-stories/jest-data): types, then its tests at 100% coverage (offline)
	pnpm exec tsc -p user-stories/jest-data
	pnpm exec jest -c user-stories/jest-data/jest.tests.config.ts

check-stories-web: ## The browser's side of the stories (web/): types, then its node:test suite at 100% coverage of what it loads (offline)
	pnpm exec tsc -p web
	node --test --experimental-test-coverage \
		--test-coverage-include='web/**/*' --test-coverage-exclude='web/**/*.test.mts' \
		--test-coverage-exclude='web/test-page.mts' \
		--test-coverage-lines=100 --test-coverage-branches=100 --test-coverage-functions=100 \
		'web/**/*.test.mts'

check-stories-import: ## user-stories/ against the blink-stories commit it pins; needs gh and the network, so not in ci
	pnpm stories:import --check --skip-unavailable

.PHONY: check-stories check-stories-verify check-stories-steps check-stories-scripts check-stories-app-map check-stories-compile check-stories-data-adapter check-stories-web check-stories-import
