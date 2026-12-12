// story-contract's coverage flush, bundled into the app of a coverage run only (see
// src/runtime/metro.mts): it sends the counters istanbul keeps in `__coverage__` to the
// fixture service, every few seconds when they changed and when the app leaves the
// foreground. It sends a file's maps only when the service asks for them, which it does once
// per run, since they are large and the same for every launch; docs/coverage.md.
//
// Bundled by Metro as it is, so it takes everything it touches as `deps`, and is tested so.

'use strict';

const EVERY_MS = 2000;

const sum = (counts) => counts.reduce((total, count) => total + count, 0);

/** Every count added up: changed when anything ran since. */
const hitsOf = (coverage) =>
  sum(
    Object.values(coverage).map(
      (file) =>
        sum(Object.values(file.s)) +
        sum(Object.values(file.f)) +
        sum(Object.values(file.b).map(sum)),
    ),
  );

/** One file as sent: its counters, and its maps when the service asked for them. */
const entryOf = (file, needed) => {
  const counters = { s: file.s, f: file.f, b: file.b };
  if (!needed.has(file.hash)) return counters;
  const { path, statementMap, fnMap, branchMap } = file;
  return { ...counters, path, statementMap, fnMap, branchMap };
};

const filesOf = (coverage, needed) => {
  const files = {};
  for (const file of Object.values(coverage))
    if (typeof file.hash === 'string') files[file.hash] = entryOf(file, needed);
  return files;
};

/**
 * deps: url, session (this launch's id), coverage() (the counters, or undefined),
 * post(url, body) (a promise of the service's answer), every(fn, ms), onBackground(fn).
 */
module.exports = function startCoverageFlush(deps) {
  let needed = new Set();
  let sent = -1;
  let sending = false;
  const send = (force) => {
    const coverage = deps.coverage();
    if (sending || coverage === undefined) return Promise.resolve();
    const hits = hitsOf(coverage);
    if (!force && hits === sent) return Promise.resolve();
    sending = true;
    const body = { session: deps.session, files: filesOf(coverage, needed) };
    return deps.post(`${deps.url}/coverage`, body).then(
      (answer) => {
        sending = false;
        sent = hits;
        needed = new Set(answer.need);
        return needed.size > 0 ? send(true) : undefined;
      },
      () => {
        sending = false;
      },
    );
  };
  deps.every(() => send(false), EVERY_MS);
  deps.onBackground(() => send(false));
  return { send };
};
