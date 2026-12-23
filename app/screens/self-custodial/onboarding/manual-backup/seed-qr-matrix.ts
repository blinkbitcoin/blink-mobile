import jsQR from "jsqr"
import QRCode from "qrcode"

import { encodeStandardSeedQr } from "../restore/seed-qr"

/** A QR code's modules, row by row: 1 is dark. */
export type SeedQrMatrix = {
  size: number
  data: Uint8Array
}

/** ECC L keeps a 12-word Standard SeedQR at version 2 (25×25), as the SeedSigner
 *  spec draws it. */
const ERROR_CORRECTION = "L"
const QUIET_ZONE_MODULES = 4
const PIXELS_PER_MODULE = 4
const RGBA = 4

/** The matrix as a black-on-white RGBA image with a quiet zone, the form jsQR reads. */
const rasterize = ({ size, data }: SeedQrMatrix) => {
  const side = (size + QUIET_ZONE_MODULES * 2) * PIXELS_PER_MODULE
  const pixels = new Uint8ClampedArray(side * side * RGBA).fill(255)
  const paintModule = (row: number, col: number) => {
    const top = (row + QUIET_ZONE_MODULES) * PIXELS_PER_MODULE
    const left = (col + QUIET_ZONE_MODULES) * PIXELS_PER_MODULE
    for (let y = top; y < top + PIXELS_PER_MODULE; y += 1) {
      const offset = (y * side + left) * RGBA
      // RGB to black; alpha stays opaque.
      for (let x = 0; x < PIXELS_PER_MODULE * RGBA; x += RGBA) {
        pixels.fill(0, offset + x, offset + x + 3)
      }
    }
  }
  for (let row = 0; row < size; row += 1) {
    for (let col = 0; col < size; col += 1) {
      if (data[row * size + col]) paintModule(row, col)
    }
  }
  return { pixels, side }
}

/** The Standard SeedQR for a 12-word phrase, built in memory and read back before it
 *  is returned. An encoder that drew a different phrase (a tampered dependency) would
 *  have the user back up a wallet that isn't theirs, so a matrix that doesn't decode
 *  to the same digits is never returned. Null then, and for an invalid phrase.
 *  Nothing here logs, reports, stores or returns the digits. */
export const buildCheckedSeedQrMatrix = (
  words: readonly string[],
): SeedQrMatrix | null => {
  const digits = encodeStandardSeedQr(words)
  if (!digits) return null

  let matrix: SeedQrMatrix
  try {
    const { modules } = QRCode.create(digits, { errorCorrectionLevel: ERROR_CORRECTION })
    // A copy, so what is drawn is exactly what was checked.
    matrix = { size: modules.size, data: Uint8Array.from(modules.data) }
  } catch {
    return null
  }

  const { pixels, side } = rasterize(matrix)
  const decoded = jsQR(pixels, side, side, { inversionAttempts: "dontInvert" })
  return decoded?.data === digits ? matrix : null
}
