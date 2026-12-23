declare module "*.svg" {
  import React from "react"
  import { SvgProps } from "react-native-svg"
  const content: React.FC<SvgProps>
  export default content
}

declare module "*.png" {
  import { ImageSourcePropType } from "react-native"
  const content: ImageSourcePropType
  export default content
}

declare module "*.gif" {
  const content: number
  export default content
}

// The part of `qrcode` (react-native-qrcode-svg's encoder) the SeedQR view uses; the
// package ships no types.
declare module "qrcode" {
  type QRCodeOptions = { errorCorrectionLevel?: "L" | "M" | "Q" | "H" }
  type QRCode = {
    modules: { size: number; data: Uint8Array }
    version: number
  }
  const QRCodeModule: { create: (text: string, options?: QRCodeOptions) => QRCode }
  export default QRCodeModule
}

declare module "*.json" {
  const content: string
  export default content
}
