import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { istanbulCoverageReporter } from '../../../src/adapters/istanbul-coverage-reporter.mts';
import { countersOf, fileCoverage, mapsOf } from '../../support/coverage.mts';

describe('istanbulCoverageReporter', () => {
  it('writes html, lcov, json-summary and json for the files', async () => {
    const directory = await mkdtemp(path.join(tmpdir(), 'story-contract-istanbul-'));
    try {
      const source = path.join(directory, 'a.ts');
      await writeFile(source, 'const a = 1;\nexport const main = () => a;\n');
      const out = path.join(directory, 'out');
      await istanbulCoverageReporter().write(
        [fileCoverage(mapsOf(source), countersOf([1, 0], [1], [1, 0]))],
        out,
      );
      const written = await readdir(out);
      for (const file of [
        'index.html',
        'lcov.info',
        'coverage-summary.json',
        'coverage-final.json',
      ])
        assert.ok(written.includes(file), file);
      const summary = JSON.parse(await readFile(path.join(out, 'coverage-summary.json'), 'utf8'));
      assert.deepEqual(summary.total.statements, { total: 2, covered: 1, skipped: 0, pct: 50 });
      assert.match(await readFile(path.join(out, 'lcov.info'), 'utf8'), /^SF:.*a\.ts$/m);
    } finally {
      await rm(directory, { recursive: true });
    }
  });
});
