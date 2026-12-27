import { renderHook } from "@testing-library/react-native"

import { useTwoFactorTurnOff } from "@app/custodial/hooks/use-two-factor-turn-off"
import { TwoFactorTier } from "@app/types/two-factor-enforcement"

const mockEnforcement = {
  tier: TwoFactorTier.Recommended as TwoFactorTier,
  balanceTier: TwoFactorTier.Recommended as TwoFactorTier,
  isBalanceTierKnown: true,
  isEnforced: true,
  isPreparingSessionStart: false,
}
jest.mock("@app/custodial/providers/two-factor-enforcement", () => ({
  useTwoFactorEnforcement: () => mockEnforcement,
}))

const mockLogAttempted = jest.fn()
const mockLogBlocked = jest.fn()
jest.mock("@app/utils/analytics", () => ({
  logTwoFactorDisableAttempted: (...args: unknown[]) => mockLogAttempted(...args),
  logTwoFactorDisableBlocked: (...args: unknown[]) => mockLogBlocked(...args),
}))

describe("useTwoFactorTurnOff", () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockEnforcement.tier = TwoFactorTier.Recommended
    mockEnforcement.balanceTier = TwoFactorTier.Recommended
    mockEnforcement.isBalanceTierKnown = true
    mockEnforcement.isEnforced = true
    mockEnforcement.isPreparingSessionStart = false
  })

  const tiersBelowEnforced = [
    TwoFactorTier.None,
    TwoFactorTier.Suggested,
    TwoFactorTier.Recommended,
  ]
  for (const tier of tiersBelowEnforced) {
    it(`lets the authenticator be turned off with a balance at tier ${tier}`, () => {
      mockEnforcement.tier = tier
      mockEnforcement.balanceTier = tier
      const { result } = renderHook(() => useTwoFactorTurnOff())

      expect(result.current.isTurnOffBlocked).toBe(false)
    })
  }

  it("refuses turning it off while the balance is at the enforced tier", () => {
    mockEnforcement.tier = TwoFactorTier.Enforced
    mockEnforcement.balanceTier = TwoFactorTier.Enforced
    const { result } = renderHook(() => useTwoFactorTurnOff())

    expect(result.current.isTurnOffBlocked).toBe(true)
  })

  /** The tier reached never lowers, but the server weighs the balance held now, so a
   *  balance that dropped since no longer blocks. */
  it("lets it be turned off once the balance has dropped below the enforced tier", () => {
    mockEnforcement.tier = TwoFactorTier.Enforced
    mockEnforcement.balanceTier = TwoFactorTier.Recommended
    const { result } = renderHook(() => useTwoFactorTurnOff())

    expect(result.current.isTurnOffBlocked).toBe(false)
    expect(result.current.isTurnOffDecided).toBe(true)
  })

  /** With the prompts off nothing of the tiers shows; the server still refuses a
   *  balance that high. */
  it("refuses nothing while the prompts do not apply", () => {
    mockEnforcement.tier = TwoFactorTier.Enforced
    mockEnforcement.balanceTier = TwoFactorTier.Enforced
    mockEnforcement.isEnforced = false
    const { result } = renderHook(() => useTwoFactorTurnOff())

    expect(result.current.isTurnOffBlocked).toBe(false)
  })

  /** Until the record is read, an account at the enforced tier would read as allowed. */
  it("is undecided while the tier reached is still being read", () => {
    mockEnforcement.isPreparingSessionStart = true
    const { result } = renderHook(() => useTwoFactorTurnOff())

    expect(result.current.isTurnOffDecided).toBe(false)
  })

  /** Until the fresh read lands the balance tier reads as None, which would allow it. */
  it("is undecided while the balance is still being read", () => {
    mockEnforcement.isBalanceTierKnown = false
    const { result } = renderHook(() => useTwoFactorTurnOff())

    expect(result.current.isTurnOffDecided).toBe(false)
  })

  it("does not wait for the balance while the prompts do not apply", () => {
    mockEnforcement.isEnforced = false
    mockEnforcement.isBalanceTierKnown = false
    const { result } = renderHook(() => useTwoFactorTurnOff())

    expect(result.current.isTurnOffDecided).toBe(true)
  })

  it("is decided once the tier reached and the balance are known", () => {
    const { result } = renderHook(() => useTwoFactorTurnOff())

    expect(result.current.isTurnOffDecided).toBe(true)
  })

  it("reports the attempt and the refusal under the tier reached", () => {
    mockEnforcement.tier = TwoFactorTier.Enforced
    mockEnforcement.balanceTier = TwoFactorTier.Enforced
    const { result } = renderHook(() => useTwoFactorTurnOff())

    result.current.reportAttempt()
    result.current.reportBlocked()

    expect(mockLogAttempted).toHaveBeenCalledWith({ tier: TwoFactorTier.Enforced })
    expect(mockLogBlocked).toHaveBeenCalledWith({ tier: TwoFactorTier.Enforced })
  })
})
