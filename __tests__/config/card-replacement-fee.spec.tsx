/**
 * `cardReplacementFeeUsd` is what the replacement's Pay button shows, while blink-card
 * charges its own fixed fee. `asNumber()` yields 0 for an empty or malformed console
 * value, which would offer the replacement for nothing, so such a value keeps the shipped
 * fee; tested against the real provider.
 */
import React from "react"
import { render, waitFor } from "@testing-library/react-native"
import { Text } from "react-native"

import {
  FeatureFlagContextProvider,
  defaultRemoteConfig,
  useRemoteConfig,
} from "@app/config/feature-flags-context"

const mockAsString = jest.fn()
const mockAsNumber = jest.fn()

jest.mock("@react-native-firebase/remote-config", () => ({
  __esModule: true,
  default: () => ({
    setDefaults: jest.fn(),
    setConfigSettings: jest.fn(),
    getValue: (key: string) => ({
      getSource: () => "remote",
      asString: () => mockAsString(key),
      asBoolean: () => false,
      asNumber: () => mockAsNumber(key),
    }),
    fetchAndActivate: jest.fn().mockResolvedValue(true),
  }),
}))

jest.mock("@app/graphql/level-context", () => ({
  useLevel: () => ({ currentLevel: "ZERO" }),
}))

jest.mock("@app/hooks/use-app-config", () => ({
  useAppConfig: () => ({ appConfig: { galoyInstance: { id: "Main" } } }),
}))

jest.mock("@app/hooks/use-has-custodial-account", () => ({
  useHasCustodialAccount: () => false,
}))

jest.mock("@app/self-custodial/analytics", () => ({
  logSelfCustodialRolloutExposed: jest.fn(),
}))

jest.mock("@app/utils/log-error", () => ({
  logError: jest.fn(),
}))

const PRICE_KEY = "cardReplacementFeeUsd"
const SENTINEL_KEY = "backupNudgeModalThreshold"
const SENTINEL_VALUE = 999

const PriceProbe: React.FC = () => {
  const { cardReplacementFeeUsd, backupNudgeModalThreshold } = useRemoteConfig()
  return (
    <>
      <Text testID="price">{String(cardReplacementFeeUsd)}</Text>
      <Text testID="sentinel">{String(backupNudgeModalThreshold)}</Text>
    </>
  )
}

const renderWithRemotePrice = (raw: string) => {
  mockAsString.mockImplementation((key: string) => (key === PRICE_KEY ? raw : ""))
  mockAsNumber.mockImplementation((key: string) => {
    if (key === SENTINEL_KEY) return SENTINEL_VALUE
    if (key === PRICE_KEY) return Number(raw) || 0
    return 0
  })

  return render(
    <FeatureFlagContextProvider>
      <PriceProbe />
    </FeatureFlagContextProvider>,
  )
}

/** The provider starts from `defaultRemoteConfig`, so the price is only read after the
 *  sentinel proves the remote values landed. */
const expectPriceAfterCommit = async (
  view: ReturnType<typeof render>,
  expected: number,
): Promise<void> => {
  await waitFor(() => {
    expect(view.getByTestId("sentinel").props.children).toBe(String(SENTINEL_VALUE))
  })
  expect(view.getByTestId("price").props.children).toBe(String(expected))
}

describe("cardReplacementFeeUsd remote config", () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it("ships the $100 blink-card charges", () => {
    expect(defaultRemoteConfig.cardReplacementFeeUsd).toBe(100)
  })

  it("uses a fee set in the console", async () => {
    await expectPriceAfterCommit(renderWithRemotePrice("120"), 120)
  })

  it("keeps the shipped fee for an empty value", async () => {
    await expectPriceAfterCommit(
      renderWithRemotePrice(""),
      defaultRemoteConfig.cardReplacementFeeUsd,
    )
  })

  it("keeps the shipped fee for a value that is not a number", async () => {
    await expectPriceAfterCommit(
      renderWithRemotePrice("100 USD"),
      defaultRemoteConfig.cardReplacementFeeUsd,
    )
  })
})
