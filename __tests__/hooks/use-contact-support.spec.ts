import { Linking } from "react-native"
import { renderHook } from "@testing-library/react-native"

import { useContactSupport } from "@app/hooks/use-contact-support"

const SUPPORT_EMAIL = "support@blink.sv"

const mockCopyToClipboard = jest.fn()

jest.mock("@app/config/feature-flags-context", () => ({
  ...jest.requireActual("@app/config/feature-flags-context"),
  useRemoteConfig: () => ({ supportEmailAddress: SUPPORT_EMAIL }),
}))

jest.mock("@app/hooks/use-clipboard", () => ({
  useClipboard: () => ({ copyToClipboard: mockCopyToClipboard }),
}))

describe("useContactSupport", () => {
  beforeEach(() => {
    jest.clearAllMocks()
    jest.spyOn(Linking, "openURL").mockResolvedValue(true)
  })

  it("exposes no way to pre-fill a support email", () => {
    const { result } = renderHook(() => useContactSupport())

    expect(Object.keys(result.current).sort()).toEqual([
      "openSupport",
      "supportEmailAddress",
    ])
  })

  it("exposes the configured support email address", () => {
    const { result } = renderHook(() => useContactSupport())

    expect(result.current.supportEmailAddress).toBe(SUPPORT_EMAIL)
  })

  it("opens a mailto link to the support email address", async () => {
    const { result } = renderHook(() => useContactSupport())

    await result.current.openSupport()

    expect(Linking.openURL).toHaveBeenCalledWith(`mailto:${SUPPORT_EMAIL}`)
    expect(mockCopyToClipboard).not.toHaveBeenCalled()
  })

  it("copies the support address when opening the mailto link rejects (no mail app)", async () => {
    jest.spyOn(Linking, "openURL").mockRejectedValue(new Error("no activity found"))
    const { result } = renderHook(() => useContactSupport())

    await result.current.openSupport()

    expect(Linking.openURL).toHaveBeenCalledWith(`mailto:${SUPPORT_EMAIL}`)
    expect(mockCopyToClipboard).toHaveBeenCalledWith({ content: SUPPORT_EMAIL })
  })
})
