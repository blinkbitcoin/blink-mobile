import { Platform } from "react-native"

import {
  graceDismissalsSpent,
  isUpdateAvailableOrRequired,
  MANDATORY_UPDATE_GRACE_DISMISSALS,
  remainingGraceDismissals,
  resolveUpdatePrompt,
  UpdatePrompt,
  withGraceDismissal,
} from "@app/components/app-update/app-update.logic"

const mobileVersions = [
  {
    __typename: "MobileVersions",
    platform: "android",
    currentSupported: 294,
    minSupported: 182,
  },
  {
    __typename: "MobileVersions",
    platform: "ios",
    currentSupported: 295,
    minSupported: 182,
  },
]

const OS = "ios" as Platform["OS"]

describe("testing isUpdateAvailableOrRequired with normal build number", () => {
  it("outdated should return true", () => {
    const buildNumber = 150
    const result = isUpdateAvailableOrRequired({ buildNumber, mobileVersions, OS })
    expect(result.required).toBe(true)
    expect(result.available).toBe(true)
  })

  it("above minSupported should should return true for available", () => {
    const buildNumber = 200
    const result = isUpdateAvailableOrRequired({ buildNumber, mobileVersions, OS })
    expect(result.required).toBe(false)
    expect(result.available).toBe(true)
  })

  it("current should return false", () => {
    const buildNumber = 295
    const result = isUpdateAvailableOrRequired({ buildNumber, mobileVersions, OS })
    expect(result.required).toBe(false)
    expect(result.available).toBe(false)
  })

  it("above should return false", () => {
    const buildNumber = 300
    const result = isUpdateAvailableOrRequired({ buildNumber, mobileVersions, OS })
    expect(result.required).toBe(false)
    expect(result.available).toBe(false)
  })
})

describe("testing isUpdateAvailableOrRequired with android abi", () => {
  it("outdated should return true", () => {
    const buildNumber = 150 + 10000000
    const result = isUpdateAvailableOrRequired({ buildNumber, mobileVersions, OS })
    expect(result.required).toBe(true)
    expect(result.available).toBe(true)
  })

  it("above minSupported should should return true for available", () => {
    const buildNumber = 200 + 10000000
    const result = isUpdateAvailableOrRequired({ buildNumber, mobileVersions, OS })
    expect(result.required).toBe(false)
    expect(result.available).toBe(true)
  })

  it("current should return false", () => {
    const buildNumber = 295 + 20000000
    const result = isUpdateAvailableOrRequired({ buildNumber, mobileVersions, OS })
    expect(result.required).toBe(false)
    expect(result.available).toBe(false)
  })

  it("above should return false", () => {
    const buildNumber = 300 + 30000000
    const result = isUpdateAvailableOrRequired({ buildNumber, mobileVersions, OS })
    expect(result.required).toBe(false)
    expect(result.available).toBe(false)
  })
})

describe("resolveUpdatePrompt", () => {
  it("is mandatory below the minimum supported build, even with an update available", () => {
    expect(resolveUpdatePrompt({ available: true, required: true })).toBe(
      UpdatePrompt.Mandatory,
    )
  })

  it("is optional below the current build only", () => {
    expect(resolveUpdatePrompt({ available: true, required: false })).toBe(
      UpdatePrompt.Optional,
    )
  })

  it("is none on the current build", () => {
    expect(resolveUpdatePrompt({ available: false, required: false })).toBe(
      UpdatePrompt.None,
    )
  })
})

describe("mandatory update grace", () => {
  it("allows two dismissals", () => {
    expect(MANDATORY_UPDATE_GRACE_DISMISSALS).toBe(2)
    expect(remainingGraceDismissals(0)).toBe(2)
    expect(remainingGraceDismissals(1)).toBe(1)
    expect(remainingGraceDismissals(2)).toBe(0)
  })

  it("reads the dismissals spent on the same minimum supported build", () => {
    expect(graceDismissalsSpent({ minSupported: 400, dismissals: 1 }, 400)).toBe(1)
  })

  it("starts a later minimum supported build from zero", () => {
    expect(graceDismissalsSpent({ minSupported: 400, dismissals: 2 }, 450)).toBe(0)
  })

  it("reads nothing stored, or a value that is not a grace record, as zero", () => {
    expect(graceDismissalsSpent(null, 400)).toBe(0)
    expect(graceDismissalsSpent("2", 400)).toBe(0)
    expect(graceDismissalsSpent({ minSupported: "400", dismissals: 2 }, 400)).toBe(0)
  })

  it("clamps a stored count to the allowance", () => {
    expect(graceDismissalsSpent({ minSupported: 400, dismissals: 9 }, 400)).toBe(2)
    expect(graceDismissalsSpent({ minSupported: 400, dismissals: -1 }, 400)).toBe(0)
  })

  it("counts one more dismissal, never past the allowance", () => {
    expect(withGraceDismissal(0, 400)).toEqual({ minSupported: 400, dismissals: 1 })
    expect(withGraceDismissal(2, 400)).toEqual({ minSupported: 400, dismissals: 2 })
  })
})

describe("isUpdateAvailableOrRequired minSupported", () => {
  it("reports the platform's minimum supported build", () => {
    const result = isUpdateAvailableOrRequired({ buildNumber: 200, mobileVersions, OS })
    expect(result.minSupported).toBe(182)
  })
})
