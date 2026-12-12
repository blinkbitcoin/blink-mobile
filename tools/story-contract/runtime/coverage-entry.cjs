// The app's side of a coverage run, run before its main module (src/runtime/metro.mts):
// wires the coverage flush to the app's globals. The transformer writes the fixture
// service's URL in place of the placeholder; docs/coverage.md.

'use strict';

const { AppState } = require('react-native');
const startCoverageFlush = require('./coverage-flush.cjs');

const post = (url, body) =>
  fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }).then((response) => {
    if (!response.ok) throw new Error(`coverage: ${response.status}`);
    return response.json();
  });

startCoverageFlush({
  url: '__STORY_COVERAGE_URL__',
  session: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`,
  // istanbul's own name for the counters.
  // oxlint-disable-next-line no-underscore-dangle
  coverage: () => globalThis.__coverage__,
  post,
  every: (fn, ms) => setInterval(fn, ms),
  onBackground: (fn) =>
    AppState.addEventListener('change', (state) => {
      if (state !== 'active') fn();
    }),
});
