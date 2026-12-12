// story-contract's story marker: what a compiled flow's `runScript` runs when the consumer
// collects coverage (contract.coverage), right after it launches the app (PHASE=setup) and
// once its setup is done (PHASE=steps). It tells the fixture service which story the flow is
// (STORY, the flow's name) and which part of it runs, so the coverage the app sends counts
// for that story, and only its steps' coverage counts. It does nothing unless the run collects
// coverage (`story-contract run --coverage` passes STORY_COVERAGE=1), so the same flows run
// without a coverage service too. Maestro runs it on the host, in its own JavaScript engine
// (not Node), with the flow's env as globals; docs/coverage.md.

var DEFAULT_URL = 'http://127.0.0.1:4010';

function fixturesUrl() {
  return typeof STORY_FIXTURES_URL === 'string' && STORY_FIXTURES_URL !== ''
    ? STORY_FIXTURES_URL
    : DEFAULT_URL;
}

function collectsCoverage() {
  return typeof STORY_COVERAGE === 'string' && STORY_COVERAGE === '1';
}

function startStory() {
  if (!collectsCoverage()) return;
  var response = http.post(`${fixturesUrl()}/story`, {
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ story: STORY, phase: PHASE }),
  });
  if (response.status !== 200) {
    throw new Error(
      `story marker "${STORY}" (${PHASE}) failed (${response.status}): ${response.body}`,
    );
  }
}

startStory();
