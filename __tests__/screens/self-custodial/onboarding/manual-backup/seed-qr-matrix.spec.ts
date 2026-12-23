import { wordlists } from "bip39"

import { buildCheckedSeedQrMatrix } from "@app/screens/self-custodial/onboarding/manual-backup/seed-qr-matrix"
import {
  decodeSeedQr,
  SeedQrStatus,
} from "@app/screens/self-custodial/onboarding/restore/seed-qr"

const mockJsQr = jest.fn()
jest.mock("jsqr", () => {
  const actual = jest.requireActual("jsqr")
  return {
    __esModule: true,
    default: (...args: unknown[]) => mockJsQr(actual.default, ...args),
  }
})

const mockCreate = jest.fn()
jest.mock("qrcode", () => {
  const actual = jest.requireActual("qrcode")
  return {
    __esModule: true,
    default: { create: (...args: unknown[]) => mockCreate(actual.create, ...args) },
  }
})

/** A public test phrase from BIP39 tooling: never holds funds. */
const PHRASE_12 =
  "attack pizza motion avocado network gather crop fresh patrol unusual wild holiday"
const WORDS = PHRASE_12.split(" ")
const DIGITS = WORDS.map((word) =>
  String(wordlists.english.indexOf(word)).padStart(4, "0"),
).join("")

/** Reads a matrix the way a camera would see it on screen: black on white, quiet zone. */
const readMatrix = (size: number, data: Uint8Array) => {
  const { default: jsQR } = jest.requireActual("jsqr")
  const scale = 4
  const side = (size + 8) * scale
  const pixels = new Uint8ClampedArray(side * side * 4).fill(255)
  const paintModule = (row: number, col: number) => {
    for (let y = (row + 4) * scale; y < (row + 5) * scale; y += 1) {
      for (let x = (col + 4) * scale; x < (col + 5) * scale; x += 1) {
        pixels.fill(0, (y * side + x) * 4, (y * side + x) * 4 + 3)
      }
    }
  }
  for (let row = 0; row < size; row += 1) {
    for (let col = 0; col < size; col += 1) {
      if (data[row * size + col]) paintModule(row, col)
    }
  }
  return jsQR(pixels, side, side)?.data
}

describe("buildCheckedSeedQrMatrix", () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockJsQr.mockImplementation((jsQR, ...args) => jsQR(...args))
    mockCreate.mockImplementation((create, ...args) => create(...args))
  })

  it("draws a 12-word phrase as a 25×25 (version 2) Standard SeedQR at ECC L", () => {
    const matrix = buildCheckedSeedQrMatrix(WORDS)

    expect(matrix?.size).toBe(25)
    expect(mockCreate).toHaveBeenCalledWith(expect.any(Function), DIGITS, {
      errorCorrectionLevel: "L",
    })
    const qr = mockCreate.mock.results[0].value
    expect(qr.version).toBe(2)
    expect(
      qr.segments.map((segment: { mode: { id: string } }) => segment.mode.id),
    ).toEqual(["Numeric"])
  })

  it("reads back, with Blink's own decoder, as the same 12 words in the same order", () => {
    const matrix = buildCheckedSeedQrMatrix(WORDS)
    if (!matrix) throw new Error("no matrix")

    const text = readMatrix(matrix.size, matrix.data)
    expect(text).toBe(DIGITS)
    expect(decodeSeedQr({ text })).toEqual({ status: SeedQrStatus.Ok, words: WORDS })
  })

  /** A tampered encoder that drew someone else's phrase would have the user back up a
   *  wallet they don't own. The read-back is what stops it reaching the screen. */
  it("returns nothing when the drawn code reads back as different digits", () => {
    mockJsQr.mockReturnValue({ data: `${DIGITS.slice(0, -4)}0003` })
    expect(buildCheckedSeedQrMatrix(WORDS)).toBeNull()
  })

  it("returns nothing when an encoder swaps in another phrase", () => {
    const other = `${"0000".repeat(11)}0003`
    mockCreate.mockImplementation((create) =>
      create(other, { errorCorrectionLevel: "L" }),
    )
    expect(buildCheckedSeedQrMatrix(WORDS)).toBeNull()
  })

  it("returns nothing when the drawn code can't be read at all", () => {
    mockJsQr.mockReturnValue(null)
    expect(buildCheckedSeedQrMatrix(WORDS)).toBeNull()
  })

  it("returns nothing when the encoder throws", () => {
    mockCreate.mockImplementation(() => {
      throw new Error("encoder failure")
    })
    expect(buildCheckedSeedQrMatrix(WORDS)).toBeNull()
  })

  it("returns nothing for a phrase that isn't a valid 12-word backup", () => {
    expect(buildCheckedSeedQrMatrix([...WORDS.slice(0, 11), "attack"])).toBeNull()
    expect(mockCreate).not.toHaveBeenCalled()
  })

  it("hands back a copy, so changing the encoder's buffer later can't change it", () => {
    const matrix = buildCheckedSeedQrMatrix(WORDS)
    const encoderData: Uint8Array = mockCreate.mock.results[0].value.modules.data
    const before = Array.from(matrix?.data ?? [])
    encoderData.fill(0)
    expect(Array.from(matrix?.data ?? [])).toEqual(before)
  })
})
