import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { importDeps } from '../../../src/cli/compose.mts';
import { parseImportConfig } from '../../../src/domain/config.mts';
import { fakeRuntime } from '../../support/runtime.mts';

describe('importDeps', () => {
  it('wires the configured source and the runtime file system', () => {
    const runtime = fakeRuntime();
    const deps = importDeps(parseImportConfig({ source: { repo: 'o/r', path: 'docs' } }), runtime);
    assert.equal(deps.source.name, 'o/r');
    assert.equal(deps.fs, runtime.fs);
    assert.equal(typeof deps.parser.parse, 'function');
    assert.equal(typeof deps.writer.render, 'function');
    assert.equal(typeof deps.features.parse, 'function');
  });
});
