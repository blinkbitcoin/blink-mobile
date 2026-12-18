import React from "react"
import { render } from "@testing-library/react-native"

import { RecoveryBundleListenerMount } from "@app/self-custodial/components/recovery-bundle-listener-mount"

const mockBundleRefresh = jest.fn()
jest.mock("@app/self-custodial/hooks/use-recovery-bundle-refresh", () => ({
  useRecoveryBundleRefresh: () => mockBundleRefresh(),
}))

const mockNotesSync = jest.fn()
jest.mock("@app/self-custodial/hooks/use-notes-to-self-cloud-sync", () => ({
  useNotesToSelfCloudSync: () => mockNotesSync(),
}))

describe("RecoveryBundleListenerMount", () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it("runs the bundle refresh and the notes to self backup for the whole session", () => {
    render(<RecoveryBundleListenerMount />)

    expect(mockBundleRefresh).toHaveBeenCalledTimes(1)
    expect(mockNotesSync).toHaveBeenCalledTimes(1)
  })

  it("renders no UI", () => {
    const { toJSON } = render(<RecoveryBundleListenerMount />)

    expect(toJSON()).toBeNull()
  })
})
