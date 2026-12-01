# Gates. Each check-<name> target runs the check:<name> package script that
# shared-workflows' check.yml runs in CI, and `make ci` runs exactly what the
# Checks and Unit jobs run (pnpm exec check-contract verifies the two agree).

check-types:
	pnpm check:types

check-lint:
	pnpm check:lint

check-format:
	pnpm check:format

check-unused:
	pnpm check:unused

check-spell:
	pnpm check:spell

check-generated:
	pnpm check:generated

check-audit:
	pnpm check:audit

check-licenses:
	pnpm check:licenses

# actionlint, zizmor and shellcheck at shared-workflows' pinned versions (via mise).
check-ci:
	pnpm check:ci

# gitleaks over the whole git history (via mise).
check-secrets:
	pnpm check:secrets

check: check-types check-lint check-format check-unused check-spell check-generated check-audit check-licenses check-ci check-secrets

# Jest with the 95% coverage floor, then every app module's own test (check-test-siblings).
test-coverage:
	pnpm test:coverage

ci: check test-coverage

# Everything the shared workflows need from this repository, in one report.
check-contract:
	pnpm exec check-contract --native-stack bare

# Day-to-day shortcuts.

check-code:
	pnpm check-code

unit:
	pnpm test

test: unit check-code

codegen:
	./supergraph.sh
	pnpm dev:codegen
	pnpm update-translations

reset-ios:
	pnpm cache:clear
	pnpm install
	pnpm ios

start:
	pnpm start

tilt-up:
	cd dev && tilt up

tilt-down:
	cd dev && tilt down

emulator:
	emulator -avd Pixel_API_36 -gpu swiftshader -wipe-data -no-boot-anim
