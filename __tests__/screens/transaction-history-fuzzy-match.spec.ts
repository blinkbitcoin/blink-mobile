import {
  FUZZY_MIN_LENGTH,
  fuzzyIncludes,
} from "@app/screens/transaction-history/fuzzy-match"

describe("fuzzyIncludes", () => {
  it("finds an exact part of the text", () => {
    expect(fuzzyIncludes("Morning coffee", "coffee")).toBe(true)
    expect(fuzzyIncludes("Morning coffee", "ning co")).toBe(true)
  })

  it("matches everything for an empty search", () => {
    expect(fuzzyIncludes("Morning coffee", "")).toBe(true)
    expect(fuzzyIncludes("", "")).toBe(true)
  })

  it("ignores case and accents on both sides", () => {
    expect(fuzzyIncludes("Café Olé", "cafe ole")).toBe(true)
    expect(fuzzyIncludes("cafe ole", "CAFÉ")).toBe(true)
    expect(fuzzyIncludes("Záložná fráza", "zaloz")).toBe(true)
  })

  const typos: ReadonlyArray<[string, string]> = [
    ["a missing letter", "cofee"],
    ["an extra letter", "cofffee"],
    ["a wrong letter", "cpffee"],
    ["two neighbours swapped", "cfofee"],
    ["a typo in the first letter", "voffee"],
    ["a typo in the last letter", "coffew"],
  ]
  typos.forEach(([typo, query]) => {
    it(`forgives ${typo}`, () => {
      expect(fuzzyIncludes("Morning coffee", query)).toBe(true)
    })
  })

  it("doesn't forgive two typos", () => {
    expect(fuzzyIncludes("Morning coffee", "cpffwe")).toBe(false)
    expect(fuzzyIncludes("Morning coffee", "cfoefe")).toBe(false)
  })

  it(`keeps searches shorter than ${FUZZY_MIN_LENGTH} letters exact`, () => {
    expect(fuzzyIncludes("tip", "tip")).toBe(true)
    expect(fuzzyIncludes("tip", "top")).toBe(false)
    expect(fuzzyIncludes("tip", "ti")).toBe(true)
    expect(fuzzyIncludes("rent", "rnt")).toBe(false)
  })

  it("forgives a typo from the shortest fuzzy length", () => {
    expect(fuzzyIncludes("rent", "rant")).toBe(true)
    expect(fuzzyIncludes("rent", "rnet")).toBe(true)
  })

  it("doesn't match unrelated text", () => {
    expect(fuzzyIncludes("Morning coffee", "dinner")).toBe(false)
    expect(fuzzyIncludes("", "coffee")).toBe(false)
  })
})
