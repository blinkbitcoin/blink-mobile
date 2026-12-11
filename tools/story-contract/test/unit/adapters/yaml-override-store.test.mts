import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { yamlOverrideStore } from '../../../src/adapters/yaml-override-store.mts';
import { StoryContractError } from '../../../src/domain/errors.mts';
import { memoryFileSystem } from '../../support/fakes.mts';

const HASH = `sha256:${'a'.repeat(64)}`;

describe('YamlOverrideStore', () => {
  it('reads every .yaml override in the directory, and nothing else', async () => {
    const fs = memoryFileSystem({
      '/o/send-001--pay.yaml': `hash: ${HASH}\nactions:\n  - { kind: back }\n`,
      '/o/README.md': '# overrides',
    });
    assert.deepEqual(await yamlOverrideStore({ fs, directory: '/o' }).load(), [
      { file: 'send-001--pay.yaml', hash: HASH, actions: [{ kind: 'back' }], requirements: [] },
    ]);
    assert.deepEqual(await yamlOverrideStore({ fs, directory: '/none' }).load(), []);
  });

  it('fails on YAML that does not parse, or a file that vanished, naming it', async () => {
    const broken = memoryFileSystem({ '/o/a--b.yaml': 'hash: [unclosed\n' });
    await assert.rejects(
      yamlOverrideStore({ fs: broken, directory: '/o' }).load(),
      (error: unknown) =>
        error instanceof StoryContractError &&
        error.code === 'invalid-override' &&
        error.message.startsWith('a--b.yaml: '),
    );
    const vanished = { ...memoryFileSystem({ '/o/a--b.yaml': '' }), read: async () => null };
    await assert.rejects(
      yamlOverrideStore({ fs: vanished, directory: '/o' }).load(),
      (error: unknown) => error instanceof StoryContractError && error.code === 'invalid-override',
    );
  });
});
