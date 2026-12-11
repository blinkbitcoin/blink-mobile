// The fixture script every compiled story flow runs (Maestro runScript) to set up its Given
// state: FIXTURE names the fixture, FIXTURE_PARAMS holds its parameters as JSON. Phase 3
// replaces this with a call to the fixture service seeding the local backend; until then a
// flow that needs a fixture fails here, by name, instead of running against the wrong state.
throw new Error(
  `story fixture "${FIXTURE}" (${FIXTURE_PARAMS}) is not available yet: the fixture service comes in phase 3`,
);
