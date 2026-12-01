import React from "react"
import { Platform } from "react-native"
import { render } from "@testing-library/react-native"

import { QRView } from "@app/screens/receive-bitcoin-screen/qr-view"
import { Invoice } from "@app/screens/receive-bitcoin-screen/payment/index.types"

/** Mocked at the module the index re-exports, rather than by spreading `react-native`
 *  itself: that spread pulls in the whole index eagerly and the dev-menu TurboModule
 *  throws under jest. */
const mockWindow = { width: 360, height: 800, scale: 2, fontScale: 1 }
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => mockWindow,
}))

jest.mock("@rn-vui/themed", () => ({
  makeStyles:
    (factory: (theme: { colors: Record<string, string> }) => Record<string, object>) =>
    () =>
      factory({
        colors: { _white: "#fff", _black: "#000", grey5: "#ccc", error: "red" },
      }),
  Text: ({ children, ...props }: { children: React.ReactNode; testID?: string }) =>
    React.createElement("Text", props, children),
  useTheme: () => ({
    theme: { colors: { primary: "#000", _white: "#fff", grey5: "#ccc", error: "red" } },
  }),
}))

jest.mock("react-native-qrcode-svg", () => "QRCode")

jest.mock("@app/assets/logo/blink-logo-icon.png", () => "mocked-logo")

const mockPressIn = jest.fn()
const mockPressOut = jest.fn()
jest.mock("@app/components/animations", () => ({
  usePressScale: () => ({
    scaleValue: { value: 1 },
    pressIn: mockPressIn,
    pressOut: mockPressOut,
  }),
}))

jest.mock("@app/components/atomic/galoy-icon", () => ({
  GaloyIcon: () => null,
}))

jest.mock("@app/components/atomic/galoy-tertiary-button", () => ({
  GaloyTertiaryButton: ({ title, onPress }: { title: string; onPress: () => void }) =>
    React.createElement("Button", { testID: "tertiary-button", onPress }, title),
}))

jest.mock("@app/components/success-animation", () => ({
  SuccessIconAnimation: ({ children }: { children: React.ReactNode }) => children,
}))

jest.mock("@app/i18n/i18n-react", () => ({
  useI18nContext: () => ({
    LL: {
      ReceiveScreen: {
        invoiceHasExpired: () => "Invoice expired",
        regenerateInvoiceButtonTitle: () => "Regenerate",
        setUsernameToAcceptViaPaycode: () => "Set username to accept via paycode",
        setUsernameButtonTitle: () => "Set username",
        pleaseWaitForConversion: () => "Please wait for conversion",
      },
    },
  }),
}))

jest.mock("@app/utils/testProps", () => ({
  testProps: (id: string) => ({ testID: id }),
}))

/** The config the QR's tap gesture was last built with, so a test can run its callbacks
 *  in the order gesture-handler would for a tap: begin, deactivate, finalize. */
type TapConfig = {
  enabled?: boolean
  onBegin?: () => void
  onDeactivate?: () => void
  onFinalize?: () => void
}
let mockTapConfig: TapConfig | undefined
jest.mock("react-native-gesture-handler", () => ({
  useTapGesture: (config: TapConfig) => {
    mockTapConfig = config
    return {}
  },
  GestureDetector: ({ children }: { children: React.ReactNode }) => children,
}))

jest.mock("react-native-reanimated", () => ({
  runOnJS: (fn: () => void) => fn,
}))

const defaultProps = {
  type: Invoice.Lightning,
  getFullUri: jest.fn(() => "lnbc1test"),
  loading: false,
  completed: false,
  err: "",
  expired: false,
  regenerateInvoiceFn: jest.fn(),
  copyToClipboard: jest.fn(),
  isPayCode: false,
  canUsePayCode: false,
  toggleIsSetLightningAddressModalVisible: jest.fn(),
}

describe("QRView", () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockTapConfig = undefined
    mockWindow.width = 360
    mockWindow.height = 800
    mockWindow.scale = 2
  })

  /** The code is square, so the window's shorter edge is what it has to fit inside. Taking
   *  the width instead clipped it in landscape, and a clipped QR cannot be scanned. */
  describe("sizing against the window", () => {
    type RenderedNode = {
      type?: string
      props?: { size?: number }
      children?: RenderedNode[] | null
    }

    const findQrSize = (
      node: RenderedNode | RenderedNode[] | null,
    ): number | undefined => {
      if (!node) return undefined
      if (Array.isArray(node)) {
        return node.map(findQrSize).find((size) => size !== undefined)
      }
      if (node.type === "QRCode") return node.props?.size
      return findQrSize(node.children ?? null)
    }

    const renderedQrSize = (): number | undefined => {
      const { toJSON } = render(<QRView {...defaultProps} />)
      return findQrSize(toJSON() as RenderedNode | RenderedNode[] | null)
    }

    it("fills the width in portrait", () => {
      expect(renderedQrSize()).toBe(194)
    })

    it("keeps the portrait size in landscape rather than following the long edge", () => {
      const portrait = renderedQrSize()

      mockWindow.width = 800
      mockWindow.height = 360

      expect(renderedQrSize()).toBe(portrait)
    })

    it("never asks for more than the shorter edge leaves", () => {
      mockWindow.width = 800
      mockWindow.height = 360

      expect(renderedQrSize()).toBeLessThanOrEqual(360)
    })
  })

  describe("tap to copy", () => {
    it("copies the payment request when the QR is tapped, with press feedback", () => {
      render(<QRView {...defaultProps} />)

      expect(mockTapConfig?.enabled).toBe(true)
      mockTapConfig?.onBegin?.()
      mockTapConfig?.onDeactivate?.()
      mockTapConfig?.onFinalize?.()

      expect(mockPressIn).toHaveBeenCalledTimes(1)
      expect(defaultProps.copyToClipboard).toHaveBeenCalledTimes(1)
      expect(mockPressOut).toHaveBeenCalledTimes(1)
    })

    it("cannot be tapped while there is no QR to copy", () => {
      render(<QRView {...defaultProps} loading={true} getFullUri={undefined} />)
      expect(mockTapConfig?.enabled).toBe(false)

      render(<QRView {...defaultProps} completed={true} />)
      expect(mockTapConfig?.enabled).toBe(false)
    })
  })

  it("renders QR code when ready with getFullUri", () => {
    const { getByTestId } = render(<QRView {...defaultProps} />)

    expect(getByTestId("QR-Code")).toBeTruthy()
  })

  it("renders success icon when completed", () => {
    const { getByTestId } = render(<QRView {...defaultProps} completed={true} />)

    expect(getByTestId("Success Icon")).toBeTruthy()
  })

  it("renders loading indicator when loading", () => {
    const { queryByTestId } = render(
      <QRView {...defaultProps} loading={true} getFullUri={undefined} />,
    )

    expect(queryByTestId("QR-Code")).toBeNull()
    expect(queryByTestId("Success Icon")).toBeNull()
  })

  it("renders error message when err is provided", () => {
    const { queryByTestId } = render(
      <QRView {...defaultProps} err="Something went wrong" loading={false} />,
    )

    expect(queryByTestId("QR-Code")).toBeNull()
  })

  it("renders expired state with regenerate button", () => {
    const { getByTestId } = render(
      <QRView {...defaultProps} expired={true} getFullUri={undefined} />,
    )

    expect(getByTestId("tertiary-button")).toBeTruthy()
  })

  it("renders set username prompt for paycode without username", () => {
    const { getByTestId } = render(
      <QRView
        {...defaultProps}
        isPayCode={true}
        canUsePayCode={false}
        getFullUri={undefined}
      />,
    )

    expect(getByTestId("tertiary-button")).toBeTruthy()
  })

  it("renders QR code for paycode with canUsePayCode", () => {
    const { getByTestId } = render(
      <QRView
        {...defaultProps}
        type={Invoice.PayCode}
        isPayCode={true}
        canUsePayCode={true}
        getFullUri={jest.fn(() => "user@blink.sv")}
      />,
    )

    expect(getByTestId("QR-Code")).toBeTruthy()
  })

  it("calls getFullUri with uppercase true", () => {
    const getFullUri = jest.fn(() => "LNBC1TEST")
    render(<QRView {...defaultProps} getFullUri={getFullUri} />)

    expect(getFullUri).toHaveBeenCalledWith({ uppercase: true })
  })

  it("renders without crashing for OnChain type", () => {
    const { getByTestId } = render(
      <QRView
        {...defaultProps}
        type={Invoice.OnChain}
        getFullUri={jest.fn(() => "bitcoin:bc1qtest")}
      />,
    )

    expect(getByTestId("QR-Code")).toBeTruthy()
  })

  describe("states without a scannable code", () => {
    it("shows the conversion wait instead of the QR while converting", () => {
      const { getByTestId, getByText, queryByTestId } = render(
        <QRView {...defaultProps} converting={true} />,
      )

      expect(getByTestId("Converting")).toBeTruthy()
      expect(getByText("Please wait for conversion")).toBeTruthy()
      expect(queryByTestId("QR-Code")).toBeNull()
      expect(mockTapConfig?.enabled).toBe(false)
    })

    it("prefers the success state over the conversion wait", () => {
      const { getByTestId, queryByTestId } = render(
        <QRView {...defaultProps} completed={true} converting={true} />,
      )

      expect(getByTestId("Success Icon")).toBeTruthy()
      expect(queryByTestId("Converting")).toBeNull()
    })

    it("shows the error text when the invoice failed", () => {
      const { getByText } = render(
        <QRView {...defaultProps} err="Something went wrong" />,
      )

      expect(getByText("Something went wrong")).toBeTruthy()
    })

    it("shows the expiry notice and regenerates on press, even with a uri available", () => {
      const { getByText, getByTestId, queryByTestId } = render(
        <QRView {...defaultProps} expired={true} />,
      )

      expect(queryByTestId("QR-Code")).toBeNull()
      expect(getByText("Invoice expired")).toBeTruthy()
      expect(getByTestId("tertiary-button").props.onPress).toBe(
        defaultProps.regenerateInvoiceFn,
      )
    })

    it("opens the username prompt from the paycode notice", () => {
      const { getByText, getByTestId } = render(
        <QRView
          {...defaultProps}
          isPayCode={true}
          canUsePayCode={false}
          getFullUri={undefined}
        />,
      )

      expect(getByText("Set username to accept via paycode")).toBeTruthy()
      expect(getByTestId("tertiary-button").props.onPress).toBe(
        defaultProps.toggleIsSetLightningAddressModalVisible,
      )
    })

    it("waits on a paycode the user can use until its uri arrives", () => {
      const { queryByTestId, queryByText } = render(
        <QRView
          {...defaultProps}
          isPayCode={true}
          canUsePayCode={true}
          getFullUri={undefined}
        />,
      )

      expect(queryByTestId("QR-Code")).toBeNull()
      expect(queryByText("Set username to accept via paycode")).toBeNull()
      expect(mockTapConfig?.enabled).toBe(false)
    })

    it("renders an empty frame when a ready invoice has no uri yet", () => {
      const { queryByTestId, queryByText } = render(
        <QRView {...defaultProps} getFullUri={undefined} />,
      )

      // Looks off: the tap gesture is enabled although no QR is on screen.
      expect(mockTapConfig?.enabled).toBe(true)
      expect(queryByTestId("QR-Code")).toBeNull()
      expect(queryByText("Invoice expired")).toBeNull()
      expect(queryByTestId("tertiary-button")).toBeNull()
    })
  })

  describe("QR content", () => {
    type QrNode = {
      type?: string
      props?: { size?: number; ecl?: string; value?: string }
      children?: QrNode[] | null
    }
    const findQr = (node: QrNode | QrNode[] | null): QrNode | undefined => {
      if (!node) return undefined
      if (Array.isArray(node)) return node.map(findQr).find(Boolean)
      if (node.type === "QRCode") return node
      return findQr(node.children ?? null)
    }
    const renderedQr = (element: React.ReactElement) =>
      findQr(render(element).toJSON() as QrNode | QrNode[] | null)?.props

    it.each([
      [Invoice.Lightning, "L"],
      [Invoice.OnChain, "M"],
      [Invoice.PayCode, "M"],
    ])("encodes a %s invoice with error correction %s", (type, ecl) => {
      expect(renderedQr(<QRView {...defaultProps} type={type} />)).toEqual(
        expect.objectContaining({ ecl, value: "lnbc1test" }),
      )
    })

    describe("on Android", () => {
      const originalOS = Platform.OS

      beforeEach(() => {
        Object.defineProperty(Platform, "OS", { configurable: true, value: "android" })
      })

      afterEach(() => {
        Object.defineProperty(Platform, "OS", { configurable: true, value: originalOS })
      })

      it("caps the size on high-density screens", () => {
        mockWindow.width = 600
        mockWindow.height = 1200
        mockWindow.scale = 3.5

        expect(renderedQr(<QRView {...defaultProps} />)?.size).toBe(240)
      })

      it("keeps the width-based size at ordinary densities", () => {
        mockWindow.scale = 3

        expect(renderedQr(<QRView {...defaultProps} />)?.size).toBe(194)
      })
    })
  })

  it("gives press feedback without copying when no copy handler is set", () => {
    render(<QRView {...defaultProps} copyToClipboard={undefined} />)

    mockTapConfig?.onBegin?.()
    mockTapConfig?.onDeactivate?.()
    mockTapConfig?.onFinalize?.()

    expect(mockPressIn).toHaveBeenCalledTimes(1)
    expect(mockPressOut).toHaveBeenCalledTimes(1)
  })
})
