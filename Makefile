# The shell scripts check-ci's shellcheck reads (the shared default is scripts/).
SHELLCHECK_PATHS := scripts dev/bin supergraph.sh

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

codegen: ## Fetch the supergraph, then regenerate the GraphQL types and the translations
	./supergraph.sh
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

tilt-up: ## Start the local backend (dev/Tiltfile)
	cd dev && tilt up

tilt-down: ## Stop the local backend
	cd dev && tilt down

emulator: ## Boot the Pixel_API_36 emulator with wiped data
	emulator -avd Pixel_API_36 -gpu swiftshader -wipe-data -no-boot-anim
