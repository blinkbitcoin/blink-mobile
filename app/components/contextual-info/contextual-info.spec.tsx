import React from "react"
import { Text as ReactNativeText, View } from "react-native"
import type { ReactTestInstance } from "react-test-renderer"
import { render, fireEvent } from "@testing-library/react-native"

import { WalletCurrency } from "@app/graphql/generated"
import { ContextualInfo } from "@app/components/contextual-info"
import { Invoice } from "@app/screens/receive-bitcoin-screen/payment/index.types"

jest.mock("@rn-vui/themed", () => ({
  Text: (props: React.ComponentProps<typeof ReactNativeText>) => (
    <ReactNativeText {...props} />
  ),
  useTheme: () => ({
    theme: {
      colors: {
        grey1: "grey1",
        primary: "primary",
      },
    },
  }),
  // Runs the real style factory so the styles the component asks for are real.
  makeStyles: (factory: (theme: { colors: Record<string, string> }) => object) => () =>
    factory({ colors: { grey1: "grey1" } }),
}))

jest.mock("@app/components/atomic/galoy-icon", () => ({
  GaloyIcon: ({ name, ...props }: { name: string }) => (
    <View {...props} testID={`galoy-icon-${name}`} />
  ),
}))

jest.mock("@app/components/expiration-time-chooser/expiration-time-modal", () => ({
  ExpirationTimeModal: ({
    isOpen,
    onSetExpirationTime,
    close,
  }: {
    isOpen: boolean
    onSetExpirationTime: (time: number) => void
    close: () => void
  }) =>
    isOpen ? (
      <View testID="expiration-modal">
        <ReactNativeText
          testID="set-expiration-30"
          onPress={() => onSetExpirationTime(30)}
        >
          30 min
        </ReactNativeText>
        <ReactNativeText testID="close-expiration" onPress={close}>
          close
        </ReactNativeText>
      </View>
    ) : null,
}))

jest.mock("@app/i18n/i18n-react", () => ({
  useI18nContext: () => ({
    LL: {
      common: {
        expirationTime: () => "Expiration time",
      },
      ReceiveScreen: {
        depositFee: ({
          fee,
          threshold,
          overFee,
        }: {
          fee: string
          threshold: string
          overFee: string
        }) =>
          `Deposit fee: ${fee} SAT for amounts under ${threshold} SAT or ${overFee} SAT for deposits over ${threshold} SAT`,
        depositFeeTiers: ({ tiers }: { tiers: string }) => `Deposit fees: ${tiers}`,
        depositFeeTierUpTo: ({ fee, max }: { fee: string; max: string }) =>
          `${fee} SAT up to ${max} SAT`,
        depositFeeTierAbove: ({ fee, min }: { fee: string; min: string }) =>
          `${fee} SAT above ${min} SAT`,
        autoConvertMinAmount: ({
          minSats,
          minFiat,
        }: {
          minSats: number
          minFiat: string
        }) =>
          `Amounts below ${minSats} SAT / ${minFiat} can't be converted to Dollar automatically. You'll receive Bitcoin instead.`,
      },
    },
  }),
}))

describe("ContextualInfo", () => {
  const mockSetExpirationTime = jest.fn()

  const defaultProps = {
    type: Invoice.Lightning,
    expirationTime: 60,
    setExpirationTime: mockSetExpirationTime,
    walletCurrency: WalletCurrency.Btc,
    canSetExpirationTime: true,
  }

  beforeEach(() => {
    jest.clearAllMocks()
  })

  describe("Lightning with canSetExpirationTime", () => {
    it("renders expiration time text", () => {
      const { getByText } = render(<ContextualInfo {...defaultProps} />)

      expect(getByText("Expiration time: 1h")).toBeTruthy()
    })

    it("opens expiration modal on press", () => {
      const { getByText, getByTestId } = render(<ContextualInfo {...defaultProps} />)

      fireEvent.press(getByText("Expiration time: 1h"))

      expect(getByTestId("expiration-modal")).toBeTruthy()
    })

    it("calls setExpirationTime and closes modal when time is selected", () => {
      const { getByText, getByTestId, queryByTestId } = render(
        <ContextualInfo {...defaultProps} />,
      )

      fireEvent.press(getByText("Expiration time: 1h"))
      fireEvent.press(getByTestId("set-expiration-30"))

      expect(mockSetExpirationTime).toHaveBeenCalledWith(30)
      expect(queryByTestId("expiration-modal")).toBeNull()
    })

    it("closes the modal without changing the time when dismissed", () => {
      const { getByText, getByTestId, queryByTestId } = render(
        <ContextualInfo {...defaultProps} />,
      )

      fireEvent.press(getByText("Expiration time: 1h"))
      fireEvent.press(getByTestId("close-expiration"))

      expect(queryByTestId("expiration-modal")).toBeNull()
      expect(mockSetExpirationTime).not.toHaveBeenCalled()
    })

    it("exposes the expiration control as a button and dims it while pressed", () => {
      const { getByRole } = render(<ContextualInfo {...defaultProps} />)

      let pressable: ReactTestInstance | null = getByRole("button", {
        name: "Expiration time",
      })
      while (pressable && typeof pressable.props.style !== "function") {
        pressable = pressable.parent
      }
      const style = pressable!.props.style
      const container = expect.objectContaining({ flexDirection: "row" })
      expect(style({ pressed: false })).toEqual([container, false])
      expect(style({ pressed: true })).toEqual([container, { opacity: 0.5 }])
    })

    it("formats minutes correctly", () => {
      const { getByText } = render(
        <ContextualInfo {...defaultProps} expirationTime={30} />,
      )

      expect(getByText("Expiration time: 30m")).toBeTruthy()
    })

    it("formats single minute correctly", () => {
      const { getByText } = render(
        <ContextualInfo {...defaultProps} expirationTime={1} />,
      )

      expect(getByText("Expiration time: 1m")).toBeTruthy()
    })

    it("formats large hours correctly", () => {
      const { getByText } = render(
        <ContextualInfo {...defaultProps} expirationTime={2880} />,
      )

      expect(getByText("Expiration time: 48h")).toBeTruthy()
    })

    it("shows empty format when expirationTime is 0", () => {
      const { getByText } = render(
        <ContextualInfo {...defaultProps} expirationTime={0} />,
      )

      expect(getByText("Expiration time")).toBeTruthy()
    })
  })

  describe("Lightning without canSetExpirationTime", () => {
    it("returns null", () => {
      const { toJSON } = render(
        <ContextualInfo {...defaultProps} canSetExpirationTime={false} />,
      )

      expect(toJSON()).toBeNull()
    })
  })

  describe("OnChain with feesInformation", () => {
    it("renders deposit fee text", () => {
      const { getByText } = render(
        <ContextualInfo
          {...defaultProps}
          type={Invoice.OnChain}
          canSetExpirationTime={false}
          feesInformation={{
            deposit: {
              minBankFee: "2500",
              minBankFeeThreshold: "1000000",
              tiers: [
                { maxAmount: "1000000", amount: "2500" },
                { maxAmount: null, amount: "5000" },
              ],
            },
          }}
        />,
      )

      expect(
        getByText(
          "Deposit fee: 2,500 SAT for amounts under 1M SAT or 5,000 SAT for deposits over 1M SAT",
        ),
      ).toBeTruthy()
    })

    it("renders a zero over-threshold fee when the unbounded tier is free", () => {
      const { getByText } = render(
        <ContextualInfo
          {...defaultProps}
          type={Invoice.OnChain}
          canSetExpirationTime={false}
          feesInformation={{
            deposit: {
              minBankFee: "2500",
              minBankFeeThreshold: "1000000",
              tiers: [
                { maxAmount: "1000000", amount: "2500" },
                { maxAmount: null, amount: "0" },
              ],
            },
          }}
        />,
      )

      expect(
        getByText(
          "Deposit fee: 2,500 SAT for amounts under 1M SAT or 0 SAT for deposits over 1M SAT",
        ),
      ).toBeTruthy()
    })

    it("names every tier when the API returns more than two", () => {
      const { getByText } = render(
        <ContextualInfo
          {...defaultProps}
          type={Invoice.OnChain}
          canSetExpirationTime={false}
          feesInformation={{
            deposit: {
              minBankFee: "2500",
              minBankFeeThreshold: "1000000",
              tiers: [
                { maxAmount: "1000000", amount: "2500" },
                { maxAmount: "5000000", amount: "4000" },
                { maxAmount: null, amount: "5000" },
              ],
            },
          }}
        />,
      )

      expect(
        getByText(
          "Deposit fees: 2,500 SAT up to 1M SAT, 4,000 SAT up to 5M SAT, 5,000 SAT above 5M SAT",
        ),
      ).toBeTruthy()
    })

    it("labels a lone unbounded tier as above zero", () => {
      const { getByText } = render(
        <ContextualInfo
          {...defaultProps}
          type={Invoice.OnChain}
          canSetExpirationTime={false}
          feesInformation={{
            deposit: {
              minBankFee: "2500",
              minBankFeeThreshold: "1000000",
              tiers: [{ maxAmount: null, amount: "3000" }],
            },
          }}
        />,
      )

      expect(getByText("Deposit fees: 3,000 SAT above 0 SAT")).toBeTruthy()
    })

    it("renders warning icon", () => {
      const { getByTestId } = render(
        <ContextualInfo
          {...defaultProps}
          type={Invoice.OnChain}
          canSetExpirationTime={false}
          feesInformation={{
            deposit: {
              minBankFee: "2500",
              minBankFeeThreshold: "1000000",
              tiers: [
                { maxAmount: "1000000", amount: "2500" },
                { maxAmount: null, amount: "5000" },
              ],
            },
          }}
        />,
      )

      expect(getByTestId("galoy-icon-warning")).toBeTruthy()
    })
  })

  describe("OnChain without feesInformation", () => {
    it("returns null", () => {
      const { toJSON } = render(
        <ContextualInfo
          {...defaultProps}
          type={Invoice.OnChain}
          canSetExpirationTime={false}
        />,
      )

      expect(toJSON()).toBeNull()
    })
  })

  describe("PayCode", () => {
    it("returns null", () => {
      const { toJSON } = render(
        <ContextualInfo
          {...defaultProps}
          type={Invoice.PayCode}
          canSetExpirationTime={false}
        />,
      )

      expect(toJSON()).toBeNull()
    })
  })

  describe("auto-convert minimum warning", () => {
    it("renders the warning with the sat minimum and its fiat equivalent", () => {
      const { getByText } = render(
        <ContextualInfo
          {...defaultProps}
          canSetExpirationTime={false}
          shouldShowAutoConvertMinWarning
          autoConvertMinSats={800}
          autoConvertMinFiat="$0.30"
        />,
      )

      expect(
        getByText(
          "Amounts below 800 SAT / $0.30 can't be converted to Dollar automatically. You'll receive Bitcoin instead.",
        ),
      ).toBeTruthy()
    })

    it("renders the warning icon for the auto-convert minimum warning", () => {
      const { getByTestId } = render(
        <ContextualInfo
          {...defaultProps}
          canSetExpirationTime={false}
          shouldShowAutoConvertMinWarning
          autoConvertMinSats={800}
        />,
      )

      expect(getByTestId("galoy-icon-warning")).toBeTruthy()
    })

    it("does NOT render the warning when the flag is false", () => {
      const { queryByText } = render(
        <ContextualInfo
          {...defaultProps}
          canSetExpirationTime={false}
          shouldShowAutoConvertMinWarning={false}
          autoConvertMinSats={800}
        />,
      )

      expect(queryByText(/Amounts below/)).toBeNull()
    })

    it("does NOT render the warning when autoConvertMinSats is undefined", () => {
      const { queryByText } = render(
        <ContextualInfo
          {...defaultProps}
          canSetExpirationTime={false}
          shouldShowAutoConvertMinWarning
        />,
      )

      expect(queryByText(/Amounts below/)).toBeNull()
    })
  })
})
