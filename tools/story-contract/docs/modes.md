# Execution modes (planned)

Phase 1 ships the import only. From phase 2 the library runs scenarios in one of two modes
over the same core, so the choice can be made later without a rewrite.

Both resolve each scenario to an `ExecutionPlan` (`src/domain/ir.mts`): an ordered list of
`Action`s on `Selector`s, plus `Requirement`s.

- **Compile-time.** `story-contract compile` emits Maestro flows that are committed and
  reviewed; `compile --check` fails when they drift from what the compiler produces, and
  `run` executes the committed files.
- **Runtime.** `story-contract run --runtime` resolves and emits into a temporary directory
  and runs at once; nothing is committed.

Only the persistence and execution adapters differ between the two; the library's E2E tests
will run both over the same fixtures and assert identical plans.
