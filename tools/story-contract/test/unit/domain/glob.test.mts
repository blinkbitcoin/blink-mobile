import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { globBase, globToRegExp, scopeMatcher } from '../../../src/domain/glob.mts';

describe('globs', () => {
  it('matches folders, names, one character, alternatives and the rest literally', () => {
    const ts = globToRegExp('app/**/*.{ts,tsx}');
    assert.ok(ts.test('app/a.ts') && ts.test('app/x/y/b.tsx'));
    assert.ok(!ts.test('app/a.js') && !ts.test('lib/app/a.ts') && !ts.test('app/a.ts.map'));
    assert.ok(globToRegExp('**/*.spec.ts').test('app/x/a.spec.ts'));
    assert.ok(globToRegExp('**/*.spec.ts').test('a.spec.ts'));
    assert.ok(globToRegExp('app/**').test('app/x/y.ts'));
    assert.ok(globToRegExp('a?c.ts').test('abc.ts') && !globToRegExp('a?c.ts').test('a/c.ts'));
    assert.ok(
      globToRegExp('app/*.ts').test('app/a.ts') && !globToRegExp('app/*.ts').test('app/x/a.ts'),
    );
    assert.ok(globToRegExp('i18n-{}.ts').test('i18n-{}.ts'));
    assert.ok(globToRegExp('a{b.ts').test('a{b.ts'));
    assert.ok(globToRegExp('a+(b).ts').test('a+(b).ts'));
    assert.ok(globToRegExp('').test('') && !globToRegExp('').test('a'));
  });

  it('finds where to look for what a glob matches', () => {
    assert.equal(globBase('app/**/*.ts'), 'app');
    assert.equal(globBase('app/screens/*.tsx'), 'app/screens');
    assert.equal(globBase('**/*.ts'), '');
    assert.equal(globBase('app/main.ts'), 'app');
    assert.equal(globBase('main.ts'), '');
  });

  it('counts what one include matches and no exclude does', () => {
    const inScope = scopeMatcher({ include: ['app/**/*.ts'], exclude: ['**/*.spec.ts'] });
    assert.ok(inScope('app/a.ts'));
    assert.ok(!inScope('app/a.spec.ts'));
    assert.ok(!inScope('lib/a.ts'));
  });
});
