import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

describe('app-map/main.mts', () => {
  it("checks the committed map against Blink's source", () => {
    const main = fileURLToPath(new URL('./main.mts', import.meta.url));
    const result = spawnSync(process.execPath, [main, '--check'], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /app-map\.json is up to date/);
  });
});
