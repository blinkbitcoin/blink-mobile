import React from "react"
import { Linking } from "react-native"
import { act, renderHook } from "@testing-library/react-native"

import TypesafeI18n from "@app/i18n/i18n-react"
import { i18nObject } from "@app/i18n/i18n-util"
import { loadLocale } from "@app/i18n/i18n-util.sync"

import { useMigrationSupportEmail } from "@app/screens/account-migration/hooks/use-migration-support-email"
import { MigrationSupportReason } from "@app/types/migration"

loadLocale("en")
const LL = i18nObject("en")
const LLSupport = LL.AccountMigration.contactSupport
const SUPPORT_EMAIL = "support@blink.sv"
const APP_VERSION = "1.2.3-test"

let mockDetails = {
  accountId: "18A4242",
  pubKey: "02abc123pubkey",
  username: "satoshin21",
  email: "email@email.com",
  phone: "+1 374 9383 993",
}
let mockCountryCode: string | undefined = "SV"
let mockIsIos = true

jest.mock("@app/utils/helper", () => ({
  ...jest.requireActual("@app/utils/helper"),
  get isIos() {
    return mockIsIos
  },
}))

jest.mock("@app/screens/account-migration/hooks/use-migration-support-details", () => ({
  useMigrationSupportDetails: () => mockDetails,
}))

jest.mock("@app/config/feature-flags-context", () => ({
  ...jest.requireActual("@app/config/feature-flags-context"),
  useRemoteConfig: () => ({ supportEmailAddress: "support@blink.sv" }),
}))

jest.mock("@app/hooks/use-device-location", () => ({
  __esModule: true,
  default: () => ({
    countryCode: mockCountryCode,
    loading: false,
    detectionFailed: false,
    source: "phone",
  }),
}))

jest.mock("react-native-device-info", () => ({
  __esModule: true,
  getReadableVersion: () => "1.2.3-test",
  default: { getReadableVersion: () => "1.2.3-test" },
}))

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <TypesafeI18n locale="en">{children}</TypesafeI18n>
)

describe("useMigrationSupportEmail", () => {
  beforeEach(() => {
    jest.clearAllMocks()
    loadLocale("en")
    mockDetails = {
      accountId: "18A4242",
      pubKey: "02abc123pubkey",
      username: "satoshin21",
      email: "email@email.com",
      phone: "+1 374 9383 993",
    }
    mockCountryCode = "SV"
    mockIsIos = true
    jest.spyOn(Linking, "openURL").mockImplementation(() => Promise.resolve())
  })

  /** The app never pre-fills a support email: the mail opens blank, whatever the reason,
   *  and the diagnostics reach support only through the copy control. */
  it("opens a blank support email with no subject or body", async () => {
    const { result } = renderHook(
      () => useMigrationSupportEmail(MigrationSupportReason.TransferFailed),
      { wrapper },
    )

    await act(async () => {
      result.current.sendSupportEmail()
    })

    expect(Linking.openURL).toHaveBeenCalledTimes(1)
    expect(Linking.openURL).toHaveBeenCalledWith(`mailto:${SUPPORT_EMAIL}`)
  })

  /** The gate handover's reason is what tells support this is the locked-without-state
   *  cohort (#4070); it has to land verbatim in the on-screen details and the copied block. */
  it("carries the gate handover's locked-without-checkpoint reason verbatim", () => {
    const { result } = renderHook(
      () => useMigrationSupportEmail(MigrationSupportReason.LockedWithoutCheckpoint),
      { wrapper },
    )

    expect(result.current.cardDetails[0]).toEqual({
      label: LLSupport.reasonLabel(),
      value: "locked-without-checkpoint",
      isIdentifier: false,
    })
    expect(result.current.supportDetailsText).toContain(
      `${LLSupport.reasonLabel()}: locked-without-checkpoint`,
    )
  })

  /** The reason does not travel with the account diagnostics, so it has to survive a
   *  device that can supply none of them. */
  it("carries the reason even when every account detail is missing", () => {
    mockDetails = { accountId: "", pubKey: "", username: "", email: "", phone: "" }
    const { result } = renderHook(
      () => useMigrationSupportEmail(MigrationSupportReason.StartRefused),
      { wrapper },
    )

    expect(result.current.supportDetailsText).toContain(
      `${LLSupport.reasonLabel()}: start-refused`,
    )
  })

  it("skips the empty diagnostics and the country when they are unavailable", () => {
    mockDetails = { ...mockDetails, username: "", email: "" }
    mockCountryCode = undefined
    const { result } = renderHook(
      () => useMigrationSupportEmail(MigrationSupportReason.TransferFailed),
      { wrapper },
    )

    expect(result.current.supportDetailsText).toBe(
      [
        `${LLSupport.reasonLabel()}: transfer-failed`,
        `${LLSupport.accountIdLabel()}: 18A4242`,
        `${LLSupport.pubKeyLabel()}: 02abc123pubkey`,
        `${LLSupport.phoneLabel()}: +1 374 9383 993`,
        `${LLSupport.platformLabel()}: iOS`,
        `${LLSupport.appVersionLabel()}: ${APP_VERSION}`,
      ].join("\n"),
    )
  })

  it("labels the platform as Android on non-iOS devices", () => {
    mockIsIos = false
    const { result } = renderHook(
      () => useMigrationSupportEmail(MigrationSupportReason.TransferFailed),
      { wrapper },
    )

    expect(result.current.supportDetailsText).toContain(
      `${LLSupport.platformLabel()}: Android`,
    )
  })

  /** The card shows what failed then who the user is, and stops there: the environment
   *  metadata is only for the clipboard. */
  it("exposes the card details with the reason first and no environment metadata", () => {
    const { result } = renderHook(
      () => useMigrationSupportEmail(MigrationSupportReason.TransferFailed),
      { wrapper },
    )

    expect(result.current.cardDetails).toEqual([
      { label: LLSupport.reasonLabel(), value: "transfer-failed", isIdentifier: false },
      { label: LLSupport.accountIdLabel(), value: "18A4242", isIdentifier: true },
      { label: LLSupport.pubKeyLabel(), value: "02abc123pubkey", isIdentifier: true },
      { label: LLSupport.usernameLabel(), value: "satoshin21", isIdentifier: false },
      { label: LLSupport.emailLabel(), value: "email@email.com", isIdentifier: false },
      { label: LLSupport.phoneLabel(), value: "+1 374 9383 993", isIdentifier: false },
    ])
  })

  /** The copyable block is the card details with the environment appended. */
  it("exposes the copyable block with the environment appended", () => {
    const { result } = renderHook(
      () => useMigrationSupportEmail(MigrationSupportReason.TransferFailed),
      { wrapper },
    )

    expect(result.current.supportDetailsText).toBe(
      [
        `${LLSupport.reasonLabel()}: transfer-failed`,
        `${LLSupport.accountIdLabel()}: 18A4242`,
        `${LLSupport.pubKeyLabel()}: 02abc123pubkey`,
        `${LLSupport.usernameLabel()}: satoshin21`,
        `${LLSupport.emailLabel()}: email@email.com`,
        `${LLSupport.phoneLabel()}: +1 374 9383 993`,
        `${LLSupport.platformLabel()}: iOS`,
        `${LLSupport.appVersionLabel()}: ${APP_VERSION}`,
        `${LLSupport.countryLabel()}: SV`,
      ].join("\n"),
    )
  })
})
