// story-contract's fixture script: what a compiled flow's `runScript` runs for each fixture.
// Maestro runs it on the host, in its own JavaScript engine (not Node), with the flow's env
// as globals: FIXTURE (the fixture's name), FIXTURE_PARAMS (its parameters as JSON) and,
// from `maestro test -e STORY_FIXTURES_URL=…`, where the fixture service listens
// (`story-contract fixtures`). The service's answer is kept as `output[FIXTURE]`, which the
// fixture's flow and the steps after it read as `${output.<fixture>.<field>}`.
//
// Point a consumer's `contract.fixtureScript` here; docs/fixtures.md.

var DEFAULT_URL = 'http://127.0.0.1:4010';

function fixturesUrl() {
  return typeof STORY_FIXTURES_URL === 'string' && STORY_FIXTURES_URL !== ''
    ? STORY_FIXTURES_URL
    : DEFAULT_URL;
}

function runFixture() {
  var response = http.post(`${fixturesUrl()}/fixture`, {
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: FIXTURE, params: JSON.parse(FIXTURE_PARAMS) }),
  });
  if (response.status !== 200) {
    throw new Error(`story fixture "${FIXTURE}" failed (${response.status}): ${response.body}`);
  }
  output[FIXTURE] = JSON.parse(response.body);
}

runFixture();
