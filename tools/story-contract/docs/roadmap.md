# Roadmap

1. **Import** (done): blink-stories → one `.feature` per story, the manifest, the source
   record, the upstream metadata and the screenshots.
2. **Resolve and compile** (planned): a deterministic step library (Cucumber Expressions over
   the consumer's step definitions; ambiguity is an error), the Maestro emitter, compile and
   runtime modes, status and pending-step reports.
3. **Fixtures** (planned): a fixture service seeding the local backend per flow.
4. **Run loop** (planned): area by area on an emulator; device-only scenarios are skipped
   loudly when no physical device is attached and never count as green.
5. **Coverage** (planned): istanbul-instrumented dev bundle, per-story attribution, a gap
   report.
6. **LLM resolver** (planned): proposals written for review, behind a flag, never in CI.

## Design selectors (SVG/Figma)

Design exports with a clean DOM (ids, classes, attributes) are a later input. Two extension
points are reserved now:

- the manifest's `design` field, `null` until a story is linked to a design export;
- the `designId` kind of `Selector` in the plan IR, which a future
  `SvgDesignSelectorStrategy` will map from design-DOM ids and classes to on-screen targets.
