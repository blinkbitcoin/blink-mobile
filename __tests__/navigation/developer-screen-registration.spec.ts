import { readFileSync } from 'node:fs';

// Rendering the full RootNavigator would require mocking dozens of screens and
// providers (and even a bare require of it trips module-scope side effects in
// the jest environment), so the release-build gate is pinned with source-level
// assertions instead — at the specifier level rather than exact source text,
// so behavior-preserving rewrites of the guard (ternary vs &&, renaming the
// const) keep passing while every way of re-introducing the module into
// release bundles (static import, re-export, unguarded require) fails.
describe('developer screen registration in root-navigator', () => {
  const navigatorSource = readFileSync(require.resolve('@app/navigation/root-navigator'), 'utf8');
  // Either quote style: the formatter decides it, not the guarantee under test.
  const SPECIFIER = /(["'])\.\.\/screens\/developer-screen\1/g;
  const REQUIRE = /require\((["'])\.\.\/screens\/developer-screen\1\)/;

  it('references the developer screen module exactly once, and only via require, so no static import or re-export can pull it into release bundles', () => {
    const occurrences = navigatorSource.match(SPECIFIER)?.length ?? 0;
    expect(occurrences).toBe(1);
    expect(navigatorSource).toMatch(REQUIRE);
  });

  it('guards that require with __DEV__ in the same declaration', () => {
    const requireIndex = navigatorSource.search(REQUIRE);
    const declarationStart = navigatorSource.lastIndexOf('\nconst ', requireIndex);
    expect(declarationStart).toBeGreaterThan(-1);
    expect(navigatorSource.slice(declarationStart, requireIndex)).toContain('__DEV__');
  });

  it('registers the developerScreen route', () => {
    expect(navigatorSource).toContain('name="developerScreen"');
  });
});
