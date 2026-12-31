import { FUZZY_MIN_LENGTH, foldForSearch, fuzzyIncludes } from '@app/utils/text-search';

describe('foldForSearch', () => {
  it('drops case and accents so a plain keyboard reaches an accented name', async () => {
    expect(foldForSearch('  Café Olé ')).toBe('cafe ole');
  });

  it('leaves scripts that do not decompose exactly as they were typed', async () => {
    // Stripping marks must not touch the letters carrying them, or a Thai or
    // Cyrillic name would fold into something no keystroke can match.
    expect(foldForSearch('Кафе')).toBe('кафе');
    expect(foldForSearch('ร้านกาแฟ')).toBe('ร้านกาแฟ');
  });
});

describe('fuzzyIncludes', () => {
  it('finds an exact part of the text', async () => {
    expect(fuzzyIncludes('Morning coffee', 'coffee')).toBe(true);
    expect(fuzzyIncludes('Morning coffee', 'ning co')).toBe(true);
  });

  it('matches everything for an empty search', async () => {
    expect(fuzzyIncludes('Morning coffee', '')).toBe(true);
    expect(fuzzyIncludes('', '')).toBe(true);
  });

  it('ignores case and accents on both sides', async () => {
    expect(fuzzyIncludes('Café Olé', 'cafe ole')).toBe(true);
    expect(fuzzyIncludes('cafe ole', 'CAFÉ')).toBe(true);
    expect(fuzzyIncludes('Záložná fráza', 'zaloz')).toBe(true);
  });

  const typos: readonly [string, string][] = [
    ['a missing letter', 'cofee'],
    ['an extra letter', 'cofffee'],
    ['a wrong letter', 'cpffee'],
    ['two neighbours swapped', 'cfofee'],
    ['a typo in the first letter', 'voffee'],
    ['a typo in the last letter', 'coffew'],
  ];
  typos.forEach(([typo, query]) => {
    it(`forgives ${typo}`, async () => {
      expect(fuzzyIncludes('Morning coffee', query)).toBe(true);
    });
  });

  it("doesn't forgive two typos", async () => {
    expect(fuzzyIncludes('Morning coffee', 'cpffwe')).toBe(false);
    expect(fuzzyIncludes('Morning coffee', 'cfoefe')).toBe(false);
  });

  it(`keeps searches shorter than ${FUZZY_MIN_LENGTH} letters exact`, async () => {
    expect(fuzzyIncludes('tip', 'tip')).toBe(true);
    expect(fuzzyIncludes('tip', 'top')).toBe(false);
    expect(fuzzyIncludes('tip', 'ti')).toBe(true);
    expect(fuzzyIncludes('rent', 'rnt')).toBe(false);
  });

  it('forgives a typo from the shortest fuzzy length', async () => {
    expect(fuzzyIncludes('rent', 'rant')).toBe(true);
    expect(fuzzyIncludes('rent', 'rnet')).toBe(true);
  });

  it("doesn't match unrelated text", async () => {
    expect(fuzzyIncludes('Morning coffee', 'dinner')).toBe(false);
    expect(fuzzyIncludes('', 'coffee')).toBe(false);
  });
});
