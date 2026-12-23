import React from "react"
import { StyleSheet } from "react-native"
import { Path } from "react-native-svg"

import AsyncStorage from "@react-native-async-storage/async-storage"
import { act, fireEvent, render, waitFor, within } from "@testing-library/react-native"
import { wordlists } from "bip39"
import jsQR from "jsqr"

import { i18nObject } from "@app/i18n/i18n-util"
import { HEADER_ICON_TOUCH_SIZE } from "@app/components/header-no-glass"
import { loadLocale } from "@app/i18n/i18n-util.sync"
import { ViewBackupPhraseScreen } from "@app/screens/self-custodial/onboarding/manual-backup/view-backup-phrase-screen"
import {
  decodeSeedQr,
  SeedQrStatus,
} from "@app/screens/self-custodial/onboarding/restore/seed-qr"
import KeyStoreWrapper from "@app/utils/storage/secureStorage"

import { ContextForScreen, ContextForScreenWithTheme } from "../../../helper"

const mockNavigate = jest.fn()
const mockPush = jest.fn()
const mockGoBack = jest.fn()
const mockSetOptions = jest.fn()
const mockDispatch = jest.fn()
/** One object for every render, like the real hook: the auth gate's effect is keyed
 *  on it, and a fresh object per render would re-prompt on every re-render. */
const mockNavigation = {
  navigate: mockNavigate,
  push: mockPush,
  goBack: mockGoBack,
  setOptions: mockSetOptions,
  dispatch: mockDispatch,
  getState: () => ({ key: "stack-key" }),
}
jest.mock("@react-navigation/native", () => ({
  ...jest.requireActual("@react-navigation/native"),
  useNavigation: () => mockNavigation,
  useRoute: () => ({ key: "view-backup-phrase-route-key" }),
}))

/** The gate removes the screen by name rather than saying "back", so a result
 *  landing after something else was pushed cannot pop that instead. */
const expectGateBouncedTheScreen = () => {
  expect(mockDispatch).toHaveBeenCalledTimes(1)
  const [action] = mockDispatch.mock.calls[0]
  expect(action.source).toBe("view-backup-phrase-route-key")
}

const mockIsSensorAvailable = jest.fn()
const mockAuthenticate = jest.fn()
jest.mock("@app/utils/biometricAuthentication", () => ({
  __esModule: true,
  default: {
    isSensorAvailable: (...args: unknown[]) => mockIsSensorAvailable(...args),
    authenticate: (...args: unknown[]) => mockAuthenticate(...args),
  },
}))

const mockReleaseScreenSecurity = jest.fn(() => Promise.resolve())
let mockLeaseReady: Promise<void> = Promise.resolve()
jest.mock("@app/utils/screen-security", () => ({
  acquireScreenSecurity: () => ({
    ready: mockLeaseReady,
    release: mockReleaseScreenSecurity,
  }),
}))

const deferred = <T,>() => {
  let resolve: (value: T) => void = () => {}
  let reject: (reason: Error) => void = () => {}
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const renderHeaderRight = () => {
  const calls = mockSetOptions.mock.calls
  const lastOptions = calls[calls.length - 1]?.[0]
  if (!lastOptions?.headerRight) throw new Error("headerRight was not set")
  return render(<ContextForScreen>{lastOptions.headerRight()}</ContextForScreen>)
}

// `headerRightNoGlass` writes `headerRight` for Android and
// `unstable_headerRightItems` for iOS, so a header is only truly absent when
// neither key was ever handed a renderer.
const headerRightWasInstalled = () =>
  mockSetOptions.mock.calls.some(
    ([options]) => options?.headerRight || options?.unstable_headerRightItems,
  )

/** The library's own jest mock, so any write the screen makes is a call to see. */
jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: jest.requireActual(
    "@react-native-async-storage/async-storage/jest/async-storage-mock",
  ),
}))

const mockCopyToClipboard = jest.fn()
jest.mock("@app/hooks", () => ({
  useClipboard: () => ({ copyToClipboard: mockCopyToClipboard }),
  // The gate is the subject under test here: real hooks, mocked native layers.
  useLocalAuthGate: jest.requireActual("@app/hooks/use-local-auth-gate").useLocalAuthGate,
  useAuthGateFailureHandler: jest.requireActual("@app/hooks/use-local-auth-gate")
    .useAuthGateFailureHandler,
}))

jest.mock("@app/config/feature-flags-context", () => ({
  useRemoteConfig: () => ({ sparkCompatibleWalletsUrl: "https://spark.example" }),
}))

/** Wrapped in a jest.fn so the deferral is assertable: the mnemonic must not be
 *  pulled while authentication is pending. */
const mockUseWalletMnemonic = jest.fn(
  () =>
    "youth indicate void nation bundle execute ritual artwork harvest genuine plunge captain",
)
jest.mock("@app/screens/self-custodial/onboarding/hooks/use-wallet-mnemonic", () => ({
  useWalletMnemonic: () => mockUseWalletMnemonic(),
}))

const mockOpenExternalUrl = jest.fn()
jest.mock("@app/utils/external", () => ({
  openExternalUrl: (...args: unknown[]) => mockOpenExternalUrl(...args),
}))

const mockToastShow = jest.fn()
jest.mock("@app/utils/toast", () => ({
  toastShow: (...args: unknown[]) => mockToastShow(...args),
}))

loadLocale("en")
const LL = i18nObject("en")

describe("ViewBackupPhraseScreen", () => {
  let mockReadIsBiometricsEnabled: jest.SpyInstance
  let mockReadIsPinEnabled: jest.SpyInstance

  /** The pin challenge resolves through callbacks handed to the pin route. */
  const challengeParams = () =>
    mockPush.mock.calls.find(([routeName]) => routeName === "pin")?.[1]

  beforeEach(() => {
    jest.clearAllMocks()
    // no factor configured by default: the reveal keeps its one-tap access
    // (the screen's explicit `required: false` product decision)
    mockReadIsBiometricsEnabled = jest
      .spyOn(KeyStoreWrapper, "readIsBiometricsEnabled")
      .mockResolvedValue({ status: "no" })
    mockReadIsPinEnabled = jest
      .spyOn(KeyStoreWrapper, "readIsPinEnabled")
      .mockResolvedValue({ status: "no" })
    mockIsSensorAvailable.mockResolvedValue(true)
    mockLeaseReady = Promise.resolve()
  })

  /** Until the screen guard is actually on, neither the words, the SeedQR nor the
   *  header toggle may exist — a pending or failed registration must not paint the
   *  mnemonic. */
  describe("screen security gate", () => {
    it("shows no words and installs no header toggle while registration is pending", async () => {
      const registration = deferred<void>()
      mockLeaseReady = registration.promise

      const { queryByText } = render(
        <ContextForScreen>
          <ViewBackupPhraseScreen />
        </ContextForScreen>,
      )
      await act(async () => {})

      expect(queryByText("youth")).toBeNull()
      expect(headerRightWasInstalled()).toBe(false)

      registration.resolve(undefined)
      await waitFor(() => expect(queryByText("youth")).toBeTruthy())
      expect(headerRightWasInstalled()).toBe(true)
    })

    it("keeps the words unmounted after registration fails", async () => {
      const registration = deferred<void>()
      mockLeaseReady = registration.promise

      const { queryByText, findByTestId } = render(
        <ContextForScreen>
          <ViewBackupPhraseScreen />
        </ContextForScreen>,
      )
      await act(async () => {})
      registration.reject(new Error("native failure"))

      expect(await findByTestId("screen-security-retry")).toBeTruthy()
      expect(queryByText("youth")).toBeNull()
      expect(headerRightWasInstalled()).toBe(false)
    })

    /** The prompt shows nothing sensitive, so it runs while the guard registers,
     *  and the words still wait for both. */
    it("keeps the words hidden after authenticating until the guard is on", async () => {
      mockReadIsBiometricsEnabled.mockResolvedValue({ status: "yes" })
      mockAuthenticate.mockImplementation((_desc: string, onSuccess: () => void) => {
        onSuccess()
      })
      const registration = deferred<void>()
      mockLeaseReady = registration.promise

      const { queryByText } = render(
        <ContextForScreen>
          <ViewBackupPhraseScreen />
        </ContextForScreen>,
      )
      await waitFor(() => expect(mockAuthenticate).toHaveBeenCalledTimes(1))

      expect(queryByText("youth")).toBeNull()
      expect(mockUseWalletMnemonic).not.toHaveBeenCalled()

      registration.resolve(undefined)
      await waitFor(() => expect(queryByText("youth")).toBeTruthy())
    })
  })

  /** A theme flip re-acquires the guard to apply the new mask color, and the gate
   *  mounts its content again while that lands. The authentication is held above
   *  the gate, so it survives that. */
  describe("a theme flip after the gate opened", () => {
    const renderInMode = (mode: "light" | "dark") => (
      <ContextForScreenWithTheme mode={mode}>
        <ViewBackupPhraseScreen />
      </ContextForScreenWithTheme>
    )

    it("does not prompt again for a user who already authenticated", async () => {
      mockReadIsBiometricsEnabled.mockResolvedValue({ status: "yes" })
      mockAuthenticate.mockImplementation((_desc: string, onSuccess: () => void) => {
        onSuccess()
      })

      const { getByText, rerender } = render(renderInMode("light"))
      await waitFor(() => expect(getByText("youth")).toBeTruthy())

      rerender(renderInMode("dark"))
      await act(async () => {})

      // The gate did re-activate: the first lease was handed back for a new one.
      expect(mockReleaseScreenSecurity).toHaveBeenCalledTimes(1)
      await waitFor(() => expect(getByText("youth")).toBeTruthy())
      expect(mockAuthenticate).toHaveBeenCalledTimes(1)
    })

    it("still accepts a pin challenge that was on screen when the theme flipped", async () => {
      mockReadIsPinEnabled.mockResolvedValue({ status: "yes" })

      const { getByText, rerender } = render(renderInMode("light"))
      await waitFor(() =>
        expect(mockPush).toHaveBeenCalledWith(
          "pin",
          expect.objectContaining({ screenPurpose: "ChallengePin" }),
        ),
      )

      rerender(renderInMode("dark"))
      await act(async () => {})
      expect(mockReleaseScreenSecurity).toHaveBeenCalledTimes(1)

      await act(async () => challengeParams().onChallengeSuccess())

      await waitFor(() => expect(getByText("youth")).toBeTruthy())
      expect(mockPush).toHaveBeenCalledTimes(1)
    })
  })

  it("renders all 12 words once the mnemonic loads", async () => {
    const { getByText } = render(
      <ContextForScreen>
        <ViewBackupPhraseScreen />
      </ContextForScreen>,
    )

    await waitFor(() => expect(getByText("youth")).toBeTruthy())
    expect(getByText("captain")).toBeTruthy()
    expect(getByText("execute")).toBeTruthy()
    expect(getByText("genuine")).toBeTruthy()
  })

  it("shows the Copy button under the words and the spark-compatible wallet link", async () => {
    const { getByText } = render(
      <ContextForScreen>
        <ViewBackupPhraseScreen />
      </ContextForScreen>,
    )

    await waitFor(() => expect(getByText("youth")).toBeTruthy())
    expect(
      getByText(LL.BackupScreen.ManualBackup.Phrase.sparkCompatibleLink()),
    ).toBeTruthy()
    expect(getByText(LL.BackupScreen.ManualBackup.Phrase.copy())).toBeTruthy()
  })

  it("announces the Copy button by its visible label, not the test id", async () => {
    const { getByText, getByTestId } = render(
      <ContextForScreen>
        <ViewBackupPhraseScreen />
      </ContextForScreen>,
    )

    await waitFor(() => expect(getByText("youth")).toBeTruthy())

    // `testProps` sets accessibilityLabel to the test id; the explicit
    // accessibilityLabel after the spread must win.
    expect(getByTestId("backup-phrase-copy").props.accessibilityLabel).toBe(
      LL.BackupScreen.ManualBackup.Phrase.copy(),
    )
  })

  it("puts the words-to-QR toggle in the header, announced by its action", async () => {
    const { getByText } = render(
      <ContextForScreen>
        <ViewBackupPhraseScreen />
      </ContextForScreen>,
    )

    await waitFor(() => expect(getByText("youth")).toBeTruthy())

    const { getByTestId } = renderHeaderRight()
    const toggle = getByTestId("backup-phrase-view-toggle")
    expect(toggle.props.accessibilityLabel).toBe(
      LL.BackupScreen.ManualBackup.Phrase.showAsQr(),
    )
    // `hitSlop` never reaches past the native header item, so the box itself is 48dp.
    expect(toggle.props.hitSlop).toBeUndefined()
    expect(StyleSheet.flatten(toggle.props.style)).toMatchObject({
      width: HEADER_ICON_TOUCH_SIZE,
      height: HEADER_ICON_TOUCH_SIZE,
    })
  })

  it("renders the do-not-share warning card", async () => {
    const { getByText } = render(
      <ContextForScreen>
        <ViewBackupPhraseScreen />
      </ContextForScreen>,
    )

    await waitFor(() => expect(getByText("youth")).toBeTruthy())
    expect(
      getByText(LL.BackupScreen.ManualBackup.Phrase.doNotShareWarning()),
    ).toBeTruthy()
  })

  it("copies the full mnemonic to the clipboard", async () => {
    const { getByText } = render(
      <ContextForScreen>
        <ViewBackupPhraseScreen />
      </ContextForScreen>,
    )

    await waitFor(() => expect(getByText("youth")).toBeTruthy())
    fireEvent.press(getByText(LL.BackupScreen.ManualBackup.Phrase.copy()))

    expect(mockCopyToClipboard).toHaveBeenCalledWith(
      expect.objectContaining({
        content: expect.stringContaining("captain"),
        message: LL.BackupScreen.ManualBackup.Phrase.copiedToast(),
      }),
    )
  })

  it("opens the spark-compatible link from the info banner", async () => {
    const { getByText } = render(
      <ContextForScreen>
        <ViewBackupPhraseScreen />
      </ContextForScreen>,
    )

    await waitFor(() => expect(getByText("youth")).toBeTruthy())
    fireEvent.press(getByText(LL.BackupScreen.ManualBackup.Phrase.sparkCompatibleLink()))

    expect(mockOpenExternalUrl).toHaveBeenCalledWith("https://spark.example")
  })

  it("renders the Test your backup CTA", async () => {
    const { getByText } = render(
      <ContextForScreen>
        <ViewBackupPhraseScreen />
      </ContextForScreen>,
    )

    await waitFor(() => expect(getByText("youth")).toBeTruthy())
    expect(getByText(LL.BackupScreen.ManualBackup.Phrase.testBackup())).toBeTruthy()
  })

  it("navigates to confirm with challenges and the dynamic success message", async () => {
    const { getByText } = render(
      <ContextForScreen>
        <ViewBackupPhraseScreen />
      </ContextForScreen>,
    )

    await waitFor(() => expect(getByText("youth")).toBeTruthy())
    fireEvent.press(getByText(LL.BackupScreen.ManualBackup.Phrase.testBackup()))

    expect(mockNavigate).toHaveBeenCalledWith(
      "selfCustodialBackupPhraseConfirm",
      expect.objectContaining({
        challenges: expect.arrayContaining([
          expect.objectContaining({
            index: expect.any(Number),
            word: expect.any(String),
          }),
        ]),
        successMessage: LL.BackupScreen.ManualBackup.Success.testSuccess(),
      }),
    )
  })

  it("does not prompt for biometrics when the setting is disabled", async () => {
    const { getByText } = render(
      <ContextForScreen>
        <ViewBackupPhraseScreen />
      </ContextForScreen>,
    )

    await waitFor(() => expect(getByText("youth")).toBeTruthy())
    expect(mockAuthenticate).not.toHaveBeenCalled()
  })

  it("shows the phrase after successful biometric auth when the setting is enabled", async () => {
    mockReadIsBiometricsEnabled.mockResolvedValue({ status: "yes" })
    mockAuthenticate.mockImplementation((_desc: string, onSuccess: () => void) => {
      onSuccess()
    })

    const { getByText } = render(
      <ContextForScreen>
        <ViewBackupPhraseScreen />
      </ContextForScreen>,
    )

    await waitFor(() => expect(getByText("youth")).toBeTruthy())
    expect(mockAuthenticate).toHaveBeenCalledWith(
      LL.BackupScreen.ManualBackup.Phrase.authDescription(),
      expect.any(Function),
      expect.any(Function),
    )
  })

  it("goes back without showing the phrase when biometric auth fails", async () => {
    mockReadIsBiometricsEnabled.mockResolvedValue({ status: "yes" })
    mockAuthenticate.mockImplementation(
      (_desc: string, _onSuccess: () => void, onFail: () => void) => {
        onFail()
      },
    )

    const { queryByText } = render(
      <ContextForScreen>
        <ViewBackupPhraseScreen />
      </ContextForScreen>,
    )

    await waitFor(() => expect(mockDispatch).toHaveBeenCalledTimes(1))
    expectGateBouncedTheScreen()
    expect(mockToastShow).toHaveBeenCalledTimes(1)
    expect(queryByText("youth")).toBeNull()
    expect(mockUseWalletMnemonic).not.toHaveBeenCalled()
  })

  it("does not show the phrase while biometric auth is pending", async () => {
    mockReadIsBiometricsEnabled.mockResolvedValue({ status: "yes" })
    mockAuthenticate.mockImplementation(() => {
      // user has not responded to the prompt yet
    })

    const { queryByText } = render(
      <ContextForScreen>
        <ViewBackupPhraseScreen />
      </ContextForScreen>,
    )

    await waitFor(() => expect(mockAuthenticate).toHaveBeenCalledTimes(1))
    expect(queryByText("youth")).toBeNull()
    // The deferral: nothing has pulled the mnemonic out of the keystore yet.
    expect(mockUseWalletMnemonic).not.toHaveBeenCalled()
  })

  it("does not install the header toggle while biometric auth is pending", async () => {
    mockReadIsBiometricsEnabled.mockResolvedValue({ status: "yes" })
    mockAuthenticate.mockImplementation(() => {
      // user has not responded to the prompt yet
    })

    render(
      <ContextForScreen>
        <ViewBackupPhraseScreen />
      </ContextForScreen>,
    )

    await waitFor(() => expect(mockAuthenticate).toHaveBeenCalledTimes(1))

    // The header is installed from a useLayoutEffect that sits above the
    // `!authenticated` early return, so an ungated version would mount the
    // words-to-QR toggle before the prompt is answered.
    expect(headerRightWasInstalled()).toBe(false)
    expect(mockCopyToClipboard).not.toHaveBeenCalled()
  })

  it("does not install the header toggle when biometric auth fails", async () => {
    mockReadIsBiometricsEnabled.mockResolvedValue({ status: "yes" })
    mockAuthenticate.mockImplementation(
      (_desc: string, _onSuccess: () => void, onFail: () => void) => {
        onFail()
      },
    )

    render(
      <ContextForScreen>
        <ViewBackupPhraseScreen />
      </ContextForScreen>,
    )

    await waitFor(() => expect(mockDispatch).toHaveBeenCalledTimes(1))
    expect(headerRightWasInstalled()).toBe(false)
  })

  it("shows Copy and installs the header toggle once biometric auth succeeds", async () => {
    mockReadIsBiometricsEnabled.mockResolvedValue({ status: "yes" })
    mockAuthenticate.mockImplementation((_desc: string, onSuccess: () => void) => {
      onSuccess()
    })

    const { getByText } = render(
      <ContextForScreen>
        <ViewBackupPhraseScreen />
      </ContextForScreen>,
    )

    await waitFor(() => expect(getByText("youth")).toBeTruthy())
    expect(headerRightWasInstalled()).toBe(true)

    fireEvent.press(getByText(LL.BackupScreen.ManualBackup.Phrase.copy()))

    expect(mockCopyToClipboard).toHaveBeenCalledWith(
      expect.objectContaining({
        content: expect.stringContaining("captain"),
      }),
    )
  })

  describe("pin fallback", () => {
    it("challenges the pin for a pin-only user instead of waving them through", async () => {
      /** The headline fix: pin on, biometrics off used to open the phrase with no
       *  challenge at all. */
      mockReadIsPinEnabled.mockResolvedValue({ status: "yes" })

      const { getByText, queryByText } = render(
        <ContextForScreen>
          <ViewBackupPhraseScreen />
        </ContextForScreen>,
      )

      await waitFor(() =>
        expect(mockPush).toHaveBeenCalledWith(
          "pin",
          expect.objectContaining({ screenPurpose: "ChallengePin" }),
        ),
      )
      expect(mockAuthenticate).not.toHaveBeenCalled()
      expect(queryByText("youth")).toBeNull()
      expect(headerRightWasInstalled()).toBe(false)
      expect(mockUseWalletMnemonic).not.toHaveBeenCalled()

      await act(async () => challengeParams().onChallengeSuccess())

      await waitFor(() => expect(getByText("youth")).toBeTruthy())
      expect(mockUseWalletMnemonic).toHaveBeenCalled()
    })

    it("falls back to the pin challenge when the biometric prompt fails", async () => {
      mockReadIsPinEnabled.mockResolvedValue({ status: "yes" })
      mockReadIsBiometricsEnabled.mockResolvedValue({ status: "yes" })
      mockAuthenticate.mockImplementation(
        (_desc: string, _onSuccess: () => void, onFail: () => void) => {
          onFail()
        },
      )

      const { queryByText } = render(
        <ContextForScreen>
          <ViewBackupPhraseScreen />
        </ContextForScreen>,
      )

      await waitFor(() =>
        expect(mockPush).toHaveBeenCalledWith(
          "pin",
          expect.objectContaining({ screenPurpose: "ChallengePin" }),
        ),
      )
      expect(mockDispatch).not.toHaveBeenCalled()
      expect(queryByText("youth")).toBeNull()

      await act(async () => challengeParams().onChallengeFailure())

      expectGateBouncedTheScreen()
      /** A deliberate decline bounces silently — the user cancelled and knows
       *  why; the settings-advice toast is for the can't-authenticate causes. */
      expect(mockToastShow).not.toHaveBeenCalled()
      expect(queryByText("youth")).toBeNull()
    })

    it("fails closed when biometrics is enabled but the sensor is gone and no pin is set", async () => {
      /** The old gate's second fail-open: a user with biometrics enabled whose
       *  enrolment vanished sailed straight through to the phrase. */
      mockReadIsBiometricsEnabled.mockResolvedValue({ status: "yes" })
      mockIsSensorAvailable.mockResolvedValue(false)

      const { queryByText } = render(
        <ContextForScreen>
          <ViewBackupPhraseScreen />
        </ContextForScreen>,
      )

      await waitFor(() => expect(mockDispatch).toHaveBeenCalledTimes(1))
      expect(mockAuthenticate).not.toHaveBeenCalled()
      expect(mockToastShow).toHaveBeenCalledTimes(1)
      expect(queryByText("youth")).toBeNull()
      expect(mockUseWalletMnemonic).not.toHaveBeenCalled()
    })
  })

  /** US-1 to US-3 of #4498: the SeedQR is a toggle inside the gated subtree, drawn
   *  from the in-memory phrase, and leaves through nothing but the screen. */
  describe("SeedQR view", () => {
    /** A public test phrase from BIP39 tooling (valid checksum): never holds funds. */
    const PHRASE =
      "attack pizza motion avocado network gather crop fresh patrol unusual wild holiday"
    const WORDS = PHRASE.split(" ")
    const DIGITS = WORDS.map((word) =>
      String(wordlists.english.indexOf(word)).padStart(4, "0"),
    ).join("")

    const originalFetch = global.fetch
    const originalXhr = global.XMLHttpRequest
    const mockFetch = jest.fn(() => {
      throw new Error("no network on the backup phrase screen")
    })
    const mockXhr = jest.fn(() => {
      throw new Error("no network on the backup phrase screen")
    })

    beforeEach(() => {
      mockUseWalletMnemonic.mockReturnValue(PHRASE)
      global.fetch = mockFetch as unknown as typeof fetch
      global.XMLHttpRequest = mockXhr as unknown as typeof XMLHttpRequest
    })

    afterEach(() => {
      global.fetch = originalFetch
      global.XMLHttpRequest = originalXhr
    })

    const pressHeaderToggle = () => {
      const { getByTestId, unmount } = renderHeaderRight()
      const toggle = getByTestId("backup-phrase-view-toggle")
      const label = toggle.props.accessibilityLabel
      act(() => fireEvent.press(toggle))
      unmount()
      return label
    }

    const renderSeedQr = async () => {
      const screen = render(
        <ContextForScreen>
          <ViewBackupPhraseScreen />
        </ContextForScreen>,
      )
      await waitFor(() => expect(screen.getByText(WORDS[0])).toBeTruthy())
      pressHeaderToggle()
      await waitFor(() =>
        expect(screen.getByTestId("backup-phrase-seed-qr")).toBeTruthy(),
      )
      return screen
    }

    /** Back from the drawn path to the modules, then read as a camera would. */
    const readDrawnQr = (d: string) => {
      const runs = [...d.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)].map((m) =>
        m.slice(1, 4).map(Number),
      )
      const size = 25
      const scale = 4
      const side = (size + 8) * scale
      const pixels = new Uint8ClampedArray(side * side * 4).fill(255)
      runs.forEach(([col, row, run]) => {
        for (let y = (row + 4) * scale; y < (row + 5) * scale; y += 1) {
          for (let x = (col + 4) * scale; x < (col + 4 + run) * scale; x += 1) {
            pixels.fill(0, (y * side + x) * 4, (y * side + x) * 4 + 3)
          }
        }
      })
      return jsQR(pixels, side, side)?.data
    }

    it("switches from the words to the SeedQR and back", async () => {
      const { getByText, queryByText, queryByTestId } = await renderSeedQr()

      expect(
        getByText(LL.BackupScreen.ManualBackup.Phrase.doNotShareWarning()),
      ).toBeTruthy()
      expect(getByText(LL.BackupScreen.ManualBackup.Phrase.seedQrInfo())).toBeTruthy()
      expect(queryByText(WORDS[0])).toBeNull()
      expect(queryByTestId("backup-phrase-copy")).toBeNull()
      expect(queryByText(LL.BackupScreen.ManualBackup.Phrase.testBackup())).toBeNull()

      expect(pressHeaderToggle()).toBe(LL.BackupScreen.ManualBackup.Phrase.showAsWords())

      await waitFor(() => expect(getByText(WORDS[0])).toBeTruthy())
      expect(queryByTestId("backup-phrase-seed-qr")).toBeNull()
      expect(getByText(LL.BackupScreen.ManualBackup.Phrase.copy())).toBeTruthy()
      expect(getByText(LL.BackupScreen.ManualBackup.Phrase.testBackup())).toBeTruthy()
    })

    it("draws a QR that Blink's own scanner reads back as the same 12 words", async () => {
      const { getByTestId } = await renderSeedQr()

      const text = readDrawnQr(
        within(getByTestId("backup-phrase-seed-qr")).UNSAFE_getByType(Path).props.d,
      )
      expect(text).toBe(DIGITS)
      expect(decodeSeedQr({ text })).toEqual({ status: SeedQrStatus.Ok, words: WORDS })
    })

    it("gives the QR a fixed label and hides the modules from screen readers on both platforms", async () => {
      const { getByTestId } = await renderSeedQr()

      const qr = getByTestId("backup-phrase-seed-qr")
      expect(qr.props).toMatchObject({
        accessible: true,
        accessibilityRole: "image",
        accessibilityLabel: LL.BackupScreen.ManualBackup.Phrase.seedQrLabel(),
      })
      expect(qr.props.children.props).toMatchObject({
        accessibilityElementsHidden: true,
        importantForAccessibility: "no-hide-descendants",
      })
    })

    it("sends the SeedQR digits nowhere: no network, storage, clipboard, toast or navigation", async () => {
      const { toJSON } = await renderSeedQr()

      expect(mockFetch).not.toHaveBeenCalled()
      expect(mockXhr).not.toHaveBeenCalled()
      expect(AsyncStorage.setItem).not.toHaveBeenCalled()
      expect(AsyncStorage.multiSet).not.toHaveBeenCalled()
      expect(AsyncStorage.mergeItem).not.toHaveBeenCalled()
      expect(AsyncStorage.multiMerge).not.toHaveBeenCalled()
      expect(mockCopyToClipboard).not.toHaveBeenCalled()
      expect(mockToastShow).not.toHaveBeenCalled()
      expect(mockNavigate).not.toHaveBeenCalled()
      expect(mockPush).not.toHaveBeenCalled()
      // Navigation options are persisted and logged state: the digits never go there.
      expect(JSON.stringify(mockSetOptions.mock.calls)).not.toContain(DIGITS)
      // Nor into any rendered prop or text.
      expect(JSON.stringify(toJSON())).not.toContain(DIGITS)
    })

    it("draws no QR while the screen guard is still registering", async () => {
      const registration = deferred<void>()
      mockLeaseReady = registration.promise

      const { queryByTestId } = render(
        <ContextForScreen>
          <ViewBackupPhraseScreen />
        </ContextForScreen>,
      )
      await act(async () => {})

      expect(queryByTestId("backup-phrase-seed-qr")).toBeNull()
      expect(headerRightWasInstalled()).toBe(false)
    })
  })
})
