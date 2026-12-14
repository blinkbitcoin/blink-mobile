import { it } from "@jest/globals"

import { sanitizeTransactionLabel } from "@app/utils/transaction-label"

describe("sanitizeTransactionLabel", () => {
  it("trims the ends", () => {
    expect(sanitizeTransactionLabel("  Rent  ")).toBe("Rent")
  })

  it("keeps a pasted label on one line", () => {
    expect(sanitizeTransactionLabel("Rent\nfor\r\nMarch\tflat")).toBe(
      "Rent for March flat",
    )
  })

  it("drops invisible and direction-changing characters", () => {
    expect(sanitizeTransactionLabel("Re\u200bnt \u202eexe.txt")).toBe("Rent exe.txt")
  })

  it("normalises accents to one form", () => {
    expect(sanitizeTransactionLabel("Cafe\u0301")).toBe("Caf\u00e9")
  })

  it("keeps at most 140 characters, counting a character outside the BMP as one", () => {
    const character = String.fromCodePoint(0x20000)
    expect(Array.from(sanitizeTransactionLabel(character.repeat(150)))).toHaveLength(140)
  })

  // Built from code points so formatting can't turn them into invisible characters.
  const zwj = String.fromCodePoint(0x200d)
  const vs16 = String.fromCodePoint(0xfe0f)
  const emoji = (...codePoints: number[]) => String.fromCodePoint(...codePoints)

  it.each([
    ["an emoji", emoji(0x1f355)],
    ["a text symbol shown as emoji", `${emoji(0x2764)}${vs16}`],
    ["a skin tone", emoji(0x1f44b, 0x1f3fd)],
    ["a ZWJ sequence", [0x1f468, 0x1f469, 0x1f467].map((c) => emoji(c)).join(zwj)],
    ["a rainbow flag", `${emoji(0x1f3f3)}${vs16}${zwj}${emoji(0x1f308)}`],
    ["a country flag", emoji(0x1f1f8, 0x1f1fb)],
    [
      "a subdivision flag",
      emoji(0x1f3f4, 0xe0067, 0xe0062, 0xe0073, 0xe0063, 0xe0074, 0xe007f),
    ],
    ["a keycap", `1${vs16}${emoji(0x20e3)}`],
  ])("strips %s, leaving one space", (_, symbol) => {
    expect(sanitizeTransactionLabel(`Rent ${symbol} March ${symbol}`)).toBe("Rent March")
  })

  it("keeps symbols that are text by default", () => {
    expect(sanitizeTransactionLabel("Rent © ™ #1")).toBe("Rent © ™ #1")
  })

  it("leaves nothing of a note that is only emoji", () => {
    expect(sanitizeTransactionLabel(emoji(0x1f355, 0x1f355))).toBe("")
  })

  it("counts the length after stripping emoji", () => {
    expect(sanitizeTransactionLabel(`${"a".repeat(140)}${emoji(0x1f355)}`)).toBe(
      "a".repeat(140),
    )
  })

  it("stores what the user wrote, unescaped", () => {
    expect(sanitizeTransactionLabel("=SUM(A1)")).toBe("=SUM(A1)")
  })
})
