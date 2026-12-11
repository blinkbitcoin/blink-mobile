import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  baseName,
  directoryOf,
  relativeSpecifier,
  resolvePath,
} from '../../../src/domain/paths.mts';
import {
  assembleModule,
  assembleTest,
  definitionProblem,
  importLines,
  relocateImports,
  withoutStrings,
} from '../../../src/domain/proposal-module.mts';

const SOURCES = [
  { specifier: '../../dsl.mts', names: ['When', 'tap', 'text', 'Then'] },
  { specifier: '../routes.mts', names: ['openHome', 'tap'] },
];

describe('proposal modules', () => {
  it('does path arithmetic on POSIX paths', () => {
    assert.equal(resolvePath('/a/b/c', '../d/./e.mts'), '/a/b/d/e.mts');
    assert.equal(relativeSpecifier('/a/b', '/a/b/c.mts'), './c.mts');
    assert.equal(relativeSpecifier('/a/b/c', '/a/d.mts'), '../../d.mts');
    assert.equal(directoryOf('/a/b.mts'), '/a');
    assert.equal(directoryOf('/b.mts'), '/');
    assert.equal(baseName('/a/b.mts'), 'b.mts');
  });

  it('imports only the names the definitions use, each from the first source with it', () => {
    assert.deepEqual(
      importLines(SOURCES, ["When('I tap \"Then\"', () => [...openHome(), tap(text('x'))])"]),
      [
        "import { When, tap, text } from '../../dsl.mts';",
        "import { openHome } from '../routes.mts';",
      ],
    );
    assert.deepEqual(importLines(SOURCES, ['  ']), []);
    assert.equal(withoutStrings(`a('x', "y", \`z\`)`), "a('', '', '')");
  });

  it('assembles a module and knows which lines hold each definition', () => {
    const { text, ranges } = assembleModule({
      header: ['Proposed.'],
      sources: SOURCES,
      definitions: ["When('a', () => [])", "Then('b',\n  () => []),"],
    });
    assert.equal(
      text,
      "// Proposed.\nimport { Then, When } from '../../dsl.mts';\n\nexport default [\n  When('a', () => []),\n  Then('b',\n    () => []),\n];\n",
    );
    assert.deepEqual(ranges, [
      { first: 5, last: 5 },
      { first: 6, last: 7 },
    ]);
  });

  it('assembles the test, with the app strings and map or without', () => {
    const parts = {
      batch: 'llm-1',
      testing: '../t.mts',
      strings: '../s.ts',
      appMap: null,
      module: './llm-1.mts',
      cases: [['When a', [], 'custodial']] as const,
    };
    const withStrings = assembleTest(parts);
    assert.match(withStrings, /\[\n\s+"When a",\n\s+\[\],\n\s+"custodial"\n\s+\]/);
    assert.match(withStrings, /await steps\.actions\(line, namespace\)/);
    assert.match(withStrings, /import \{ i18nStringCatalog, stepTester \} from '\.\.\/t\.mts';/);
    assert.match(withStrings, /import strings from '\.\.\/s\.ts';/);
    assert.match(withStrings, /stepTester\(proposed, i18nStringCatalog\(strings\)\)/);
    const open = assembleTest({ ...parts, strings: null });
    assert.match(open, /import \{ stepTester \} from '\.\.\/t\.mts';/);
    assert.match(open, /const steps = stepTester\(proposed\);/);
    const mapped = assembleTest({ ...parts, appMap: '../m.mts' });
    assert.match(
      mapped,
      /import \{ i18nStringCatalog, jsonAppMap, stepTester \} from '\.\.\/t\.mts';\nimport strings from '\.\.\/s\.ts';\nimport appMap from '\.\.\/m\.mts';/,
    );
    assert.match(
      mapped,
      /stepTester\(proposed, i18nStringCatalog\(strings\), jsonAppMap\(appMap\)\)/,
    );
    const mapOnly = assembleTest({ ...parts, strings: null, appMap: '../m.mts' });
    assert.match(mapOnly, /import \{ jsonAppMap, openStringCatalog, stepTester \}/);
    assert.match(mapOnly, /stepTester\(proposed, openStringCatalog\(\), jsonAppMap\(appMap\)\)/);
    assert.doesNotMatch(mapOnly, /import strings/);
  });

  it('rewrites relative imports to name the same files from another directory', () => {
    const text =
      "import a from '../../x.mts';\nimport b from './y.mts';\nimport c from 'node:fs';\n";
    assert.equal(
      relocateImports(text, { from: '/r/steps/proposed', to: '/r/steps', moved: new Map() }),
      "import a from '../x.mts';\nimport b from './proposed/y.mts';\nimport c from 'node:fs';\n",
    );
    const moved = new Map([['/r/steps/proposed/y.mts', '/r/steps/y.mts']]);
    assert.match(
      relocateImports(text, { from: '/r/steps/proposed', to: '/r/steps', moved }),
      /import b from '\.\/y\.mts';/,
    );
  });

  it('lets through one plain DSL call, and nothing else', () => {
    assert.equal(definitionProblem("When('I tap {string}', (label) => [tap(text(label))]),"), null);
    assert.equal(definitionProblem("Then('the word for is', () => [])"), null);
    const notOne = /is not one step/;
    assert.match(definitionProblem("console.log('x')") ?? '', notOne);
    assert.match(definitionProblem("When('a', () => []); process.exit()") ?? '', notOne);
    assert.match(definitionProblem("When('a', () => [] ") ?? '', notOne);
    assert.match(definitionProblem("When('a', () => process.exit())") ?? '', /uses "process"/);
    assert.match(definitionProblem("When('a', () => [].constructor)") ?? '', /"constructor"/);
    const template = ['When(', "'a', () => [`$", '{1}`])'].join('');
    assert.match(definitionProblem(template) ?? '', /template literal/);
  });
});
