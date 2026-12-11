import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { renderOverride, yamlOverrideStore } from '../../../src/adapters/yaml-override-store.mts';
import { StoryContractError } from '../../../src/domain/errors.mts';
import { memoryFileSystem } from '../../support/fakes.mts';

const HASH = `sha256:${'a'.repeat(64)}`;

describe('YamlOverrideStore', () => {
  it('reads every .yaml override directly in the directory, and nothing else (proposals aside)', async () => {
    const fs = memoryFileSystem({
      '/o/send-001--pay.yaml': `hash: ${HASH}\nactions:\n  - { kind: back }\n`,
      '/o/README.md': '# overrides',
      '/o/proposed/send-001--other.yaml': 'not reviewed: never read',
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

  it('renders an override as a reviewed one is written, and reads it back the same', async () => {
    const override = {
      file: 'a--b.yaml',
      hash: HASH,
      actions: [{ kind: 'tap' as const, target: { kind: 'text' as const, value: 'Send: now' } }],
      requirements: [{ kind: 'physical-device:camera' as const, reason: 'override a--b.yaml' }],
    };
    const text = renderOverride(override);
    assert.equal(
      text,
      `hash: ${HASH}\nrequires: [physical-device:camera]\nactions:\n  - { kind: tap, target: { kind: text, value: "Send: now" } }\n`,
    );
    const fs = memoryFileSystem({ '/o/a--b.yaml': text });
    assert.deepEqual(await yamlOverrideStore({ fs, directory: '/o' }).load(), [override]);
  });

  it('keeps a long action on one line, so it reads back', async () => {
    const long =
      'This field does not accept phone numbers, so type a username or an address instead';
    const override = {
      file: 'a--b.yaml',
      hash: HASH,
      actions: [{ kind: 'expectVisible' as const, target: { kind: 'text' as const, value: long } }],
      requirements: [],
    };
    const text = renderOverride(override);
    assert.equal(text.split('\n').length, 4);
    const fs = memoryFileSystem({ '/o/a--b.yaml': text });
    assert.deepEqual(await yamlOverrideStore({ fs, directory: '/o' }).load(), [override]);
  });
});
