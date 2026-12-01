import React from "react"
import { StyleSheet, Text as RNText, TextInput as RNTextInput, View } from "react-native"
import { render, fireEvent } from "@testing-library/react-native"

import { ShippingAddressForm } from "@app/components/card-screen/shipping-address-form"
import { ShippingAddress } from "@app/screens/card-screen/types"

jest.mock("@rn-vui/themed", () => ({
  Text: (props: React.ComponentProps<typeof RNText>) => <RNText {...props} />,
  useTheme: () => ({
    theme: {
      colors: {
        black: "#000000",
        grey2: "#666666",
        grey3: "#CCCCCC",
        grey5: "#F5F5F5",
        primary: "#3B82F6",
      },
    },
  }),
  makeStyles: (factory: () => Record<string, object>) => () => factory(),
}))

const mockNavigate = jest.fn()
const mockGoBack = jest.fn()

jest.mock("@react-navigation/native", () => ({
  useNavigation: () => ({
    navigate: mockNavigate,
    goBack: mockGoBack,
  }),
}))

jest.mock("@app/i18n/i18n-react", () => ({
  useI18nContext: () => ({
    LL: {
      CardFlow: {
        ShippingAddress: {
          firstName: () => "First name",
          lastName: () => "Last name",
          addressLine1: () => "Address line 1",
          addressLine2: () => "Address line 2",
          city: () => "City",
          country: () => "Country",
          labels: {
            state: () => "State",
            province: () => "Province",
            prefecture: () => "Prefecture",
            oblast: () => "Oblast",
            department: () => "Department",
            county: () => "County",
            district: () => "District",
            doSi: () => "Do/Si",
            island: () => "Island",
            emirate: () => "Emirate",
            parish: () => "Parish",
            region: () => "Region",
            zip: () => "ZIP code",
            postalCode: () => "Postal code",
            eircode: () => "Eircode",
            pin: () => "PIN code",
          },
          noPOBoxes: () => "P.O. Boxes are not allowed",
        },
      },
      common: {
        validation: {
          required: () => "Required",
          minChars: ({ min }: { min: number }) => `Min ${min} chars`,
          invalidPostalCode: () => "Invalid postal code",
          invalidRegion: () => "Invalid region",
        },
      },
    },
  }),
}))

jest.mock(
  "@app/utils/address-metadata",
  () =>
    jest.requireActual<
      typeof import("../../../__tests__/screens/card-screen/helpers/mock-address-metadata")
    >("../../../__tests__/screens/card-screen/helpers/mock-address-metadata")
      .mockAddressMetadata,
)

jest.mock("@app/components/card-screen/input-field", () => ({
  InputField: ({
    label,
    value,
    onPress,
    onChangeText,
    errorMessage,
  }: {
    label: string
    value: string
    onPress?: () => void
    onChangeText?: (text: string) => void
    errorMessage?: string
  }) => (
    <View testID={`input-field-${label}`} accessibilityHint={value}>
      <RNText>{label}</RNText>
      {onChangeText ? (
        <RNTextInput
          testID={`text-input-${label}`}
          value={value}
          onChangeText={onChangeText}
        />
      ) : (
        <RNText>{value}</RNText>
      )}
      {onPress && (
        <View testID={`press-${label}`} onTouchEnd={onPress}>
          <RNText>press</RNText>
        </View>
      )}
      {errorMessage !== undefined && (
        <RNText testID={`error-${label}`}>{errorMessage}</RNText>
      )}
    </View>
  ),
  ValueStyle: {
    Bold: "bold",
    Regular: "regular",
  },
}))

describe("ShippingAddressForm", () => {
  const mockAddress: ShippingAddress = {
    firstName: "Satoshi",
    lastName: "Nakamoto",
    line1: "123 Main Street",
    line2: "Apt 4B",
    city: "New York",
    region: "NY",
    postalCode: "10001",
    countryCode: "US",
  }

  const defaultProps = {
    address: mockAddress,
    onAddressChange: jest.fn(),
  }

  beforeEach(jest.clearAllMocks)

  describe("rendering", () => {
    it("renders without crashing", () => {
      const { toJSON } = render(<ShippingAddressForm {...defaultProps} />)

      expect(toJSON()).toBeTruthy()
    })

    it("displays all field labels", () => {
      const { getByText } = render(<ShippingAddressForm {...defaultProps} />)

      expect(getByText("First name")).toBeTruthy()
      expect(getByText("Last name")).toBeTruthy()
      expect(getByText("Address line 1")).toBeTruthy()
      expect(getByText("Address line 2")).toBeTruthy()
      expect(getByText("City")).toBeTruthy()
      expect(getByText("State")).toBeTruthy()
      expect(getByText("ZIP code")).toBeTruthy()
      expect(getByText("Country")).toBeTruthy()
    })
  })

  describe("showFullName", () => {
    it("shows name fields by default", () => {
      const { getByTestId } = render(<ShippingAddressForm {...defaultProps} />)

      expect(getByTestId("input-field-First name")).toBeTruthy()
      expect(getByTestId("input-field-Last name")).toBeTruthy()
    })

    it("shows name fields when showFullName is true", () => {
      const { getByTestId } = render(
        <ShippingAddressForm {...defaultProps} showFullName={true} />,
      )

      expect(getByTestId("input-field-First name")).toBeTruthy()
      expect(getByTestId("input-field-Last name")).toBeTruthy()
    })

    it("hides name fields when showFullName is false", () => {
      const { queryByTestId } = render(
        <ShippingAddressForm {...defaultProps} showFullName={false} />,
      )

      expect(queryByTestId("input-field-First name")).toBeNull()
      expect(queryByTestId("input-field-Last name")).toBeNull()
    })
  })

  describe("inline editing", () => {
    it("calls onAddressChange when first name changes", () => {
      const { getByTestId } = render(<ShippingAddressForm {...defaultProps} />)

      fireEvent.changeText(getByTestId("text-input-First name"), "Hal")

      expect(defaultProps.onAddressChange).toHaveBeenCalledWith({
        ...mockAddress,
        firstName: "Hal",
      })
    })

    it("calls onAddressChange when last name changes", () => {
      const { getByTestId } = render(<ShippingAddressForm {...defaultProps} />)

      fireEvent.changeText(getByTestId("text-input-Last name"), "Finney")

      expect(defaultProps.onAddressChange).toHaveBeenCalledWith({
        ...mockAddress,
        lastName: "Finney",
      })
    })

    it("calls onAddressChange when address line 1 changes", () => {
      const { getByTestId } = render(<ShippingAddressForm {...defaultProps} />)

      fireEvent.changeText(getByTestId("text-input-Address line 1"), "456 Oak Ave")

      expect(defaultProps.onAddressChange).toHaveBeenCalledWith({
        ...mockAddress,
        line1: "456 Oak Ave",
      })
    })

    it("calls onAddressChange when address line 2 changes", () => {
      const { getByTestId } = render(<ShippingAddressForm {...defaultProps} />)

      fireEvent.changeText(getByTestId("text-input-Address line 2"), "Suite 100")

      expect(defaultProps.onAddressChange).toHaveBeenCalledWith({
        ...mockAddress,
        line2: "Suite 100",
      })
    })
  })

  describe("validation errors via errorMessage", () => {
    it("passes PO Box error to line1 errorMessage", () => {
      const address = { ...mockAddress, line1: "P.O. Box 123" }
      const { getByTestId } = render(
        <ShippingAddressForm {...defaultProps} address={address} />,
      )

      expect(getByTestId("error-Address line 1").props.children).toBe(
        "P.O. Boxes are not allowed",
      )
    })

    it("passes PO Box error to line2 errorMessage", () => {
      const address = { ...mockAddress, line2: "PO Box 456" }
      const { getByTestId } = render(
        <ShippingAddressForm {...defaultProps} address={address} />,
      )

      expect(getByTestId("error-Address line 2").props.children).toBe(
        "P.O. Boxes are not allowed",
      )
    })

    it("does not pass errorMessage for valid address fields", () => {
      const { queryByTestId } = render(<ShippingAddressForm {...defaultProps} />)

      expect(queryByTestId("error-Address line 1")).toBeNull()
      expect(queryByTestId("error-ZIP code")).toBeNull()
    })

    it("passes invalid postal code error to errorMessage", () => {
      const address = { ...mockAddress, postalCode: "ABCDE" }
      const { getByTestId } = render(
        <ShippingAddressForm {...defaultProps} address={address} />,
      )

      expect(getByTestId("error-ZIP code").props.children).toBe("Invalid postal code")
    })

    it("does not flag city with 1 character (minLength is 1)", () => {
      const address = { ...mockAddress, city: "X" }
      const { queryByTestId } = render(
        <ShippingAddressForm {...defaultProps} address={address} />,
      )

      expect(queryByTestId("error-City")).toBeNull()
    })
  })

  describe("onValidityChange", () => {
    it("calls onValidityChange with true for a complete address", () => {
      const onValidityChange = jest.fn()
      render(
        <ShippingAddressForm {...defaultProps} onValidityChange={onValidityChange} />,
      )

      expect(onValidityChange).toHaveBeenCalledWith(true)
    })

    it("calls onValidityChange with false for an incomplete address", () => {
      const onValidityChange = jest.fn()
      const emptyAddress: ShippingAddress = {
        firstName: "",
        lastName: "",
        line1: "",
        line2: "",
        city: "",
        region: "",
        postalCode: "",
        countryCode: "",
      }
      render(
        <ShippingAddressForm
          {...defaultProps}
          address={emptyAddress}
          onValidityChange={onValidityChange}
        />,
      )

      expect(onValidityChange).toHaveBeenCalledWith(false)
    })

    it("calls onValidityChange with false when firstName is too short", () => {
      const onValidityChange = jest.fn()
      render(
        <ShippingAddressForm
          {...defaultProps}
          address={{ ...mockAddress, firstName: "A" }}
          onValidityChange={onValidityChange}
        />,
      )

      expect(onValidityChange).toHaveBeenCalledWith(false)
    })

    it("calls onValidityChange with false for PO Box address", () => {
      const onValidityChange = jest.fn()
      render(
        <ShippingAddressForm
          {...defaultProps}
          address={{ ...mockAddress, line1: "P.O. Box 123" }}
          onValidityChange={onValidityChange}
        />,
      )

      expect(onValidityChange).toHaveBeenCalledWith(false)
    })

    it("does not crash when onValidityChange is not provided", () => {
      expect(() => {
        render(<ShippingAddressForm {...defaultProps} />)
      }).not.toThrow()
    })
  })

  describe("interactions", () => {
    it("navigates to state selection screen", () => {
      const { getByTestId } = render(<ShippingAddressForm {...defaultProps} />)

      fireEvent(getByTestId("press-State"), "touchEnd")

      expect(mockNavigate).toHaveBeenCalledWith("selectionScreen", {
        title: "State",
        options: [
          { value: "NY", label: "New York" },
          { value: "CA", label: "California" },
        ],
        selectedValue: "NY",
        onSelect: expect.any(Function),
      })
    })

    it("navigates to country selection screen", () => {
      const { getByTestId } = render(<ShippingAddressForm {...defaultProps} />)

      fireEvent(getByTestId("press-Country"), "touchEnd")

      expect(mockNavigate).toHaveBeenCalledWith("selectionScreen", {
        title: "Country",
        options: [
          { value: "US", label: "United States" },
          { value: "CA", label: "Canada" },
          { value: "SV", label: "El Salvador" },
          { value: "JP", label: "Japan" },
          { value: "GB", label: "United Kingdom" },
        ],
        selectedValue: "US",
        onSelect: expect.any(Function),
      })
    })
  })

  describe("grid fields", () => {
    it("calls onAddressChange when city changes", () => {
      const { getByTestId } = render(<ShippingAddressForm {...defaultProps} />)

      fireEvent.changeText(getByTestId("text-input-City"), "Boston")

      expect(defaultProps.onAddressChange).toHaveBeenCalledWith({
        ...mockAddress,
        city: "Boston",
      })
    })

    it("calls onAddressChange when the postal code changes", () => {
      const { getByTestId } = render(<ShippingAddressForm {...defaultProps} />)

      fireEvent.changeText(getByTestId("text-input-ZIP code"), "02108")

      expect(defaultProps.onAddressChange).toHaveBeenCalledWith({
        ...mockAddress,
        postalCode: "02108",
      })
    })

    it("passes the required error to an empty city", () => {
      const { getByTestId } = render(
        <ShippingAddressForm {...defaultProps} address={{ ...mockAddress, city: "" }} />,
      )

      expect(getByTestId("error-City").props.children).toBe("Required")
    })

    it("passes min-length errors to too-short names", () => {
      const { getByTestId } = render(
        <ShippingAddressForm
          {...defaultProps}
          address={{ ...mockAddress, firstName: "A", lastName: "B" }}
        />,
      )

      expect(getByTestId("error-First name").props.children).toBe("Min 2 chars")
      expect(getByTestId("error-Last name").props.children).toBe("Min 2 chars")
    })

    it("shows the country label for the country code", () => {
      const { getByTestId } = render(<ShippingAddressForm {...defaultProps} />)

      expect(getByTestId("input-field-Country").props.accessibilityHint).toBe(
        "United States",
      )
    })

    it("lays the grid rows out side by side with flexible items", () => {
      const { getByTestId } = render(<ShippingAddressForm {...defaultProps} />)

      type TreeNode = { props: { style?: object }; parent: TreeNode | null }
      const styledAncestor = (node: TreeNode): TreeNode => {
        let current = node.parent
        // Composite and host View share one style object, so skip repeats
        while (
          current &&
          (!current.props.style || current.props.style === node.props.style)
        )
          current = current.parent
        if (!current) throw new Error("no styled ancestor")
        return current
      }

      const gridItem = styledAncestor(
        getByTestId("input-field-City") as unknown as TreeNode,
      )
      const gridRow = styledAncestor(gridItem)
      expect(StyleSheet.flatten(gridItem.props.style)).toEqual({ flex: 1 })
      expect(StyleSheet.flatten(gridRow.props.style)).toEqual({
        flexDirection: "row",
        gap: 12,
      })
    })
  })

  describe("country without regions", () => {
    const japanAddress: ShippingAddress = {
      ...mockAddress,
      region: "Tokyo",
      postalCode: "100-0001",
      countryCode: "JP",
    }

    it("renders a free-text region field with the generic label", () => {
      const { getByTestId, queryByTestId } = render(
        <ShippingAddressForm {...defaultProps} address={japanAddress} />,
      )

      expect(getByTestId("text-input-Region").props.value).toBe("Tokyo")
      expect(queryByTestId("press-Region")).toBeNull()
      expect(queryByTestId("input-field-Prefecture")).toBeNull()
      expect(getByTestId("input-field-Postal code")).toBeTruthy()
    })

    it("calls onAddressChange when the free-text region changes", () => {
      const { getByTestId } = render(
        <ShippingAddressForm {...defaultProps} address={japanAddress} />,
      )

      fireEvent.changeText(getByTestId("text-input-Region"), "Osaka")

      expect(defaultProps.onAddressChange).toHaveBeenCalledWith({
        ...japanAddress,
        region: "Osaka",
      })
    })
  })

  describe("selection callbacks", () => {
    type SelectionParams = { onSelect: (value: string) => void }
    const lastSelectionParams = () =>
      mockNavigate.mock.calls[mockNavigate.mock.calls.length - 1][1] as SelectionParams

    it("updates the region and goes back when a state is picked", () => {
      const { getByTestId } = render(<ShippingAddressForm {...defaultProps} />)

      fireEvent(getByTestId("press-State"), "touchEnd")
      lastSelectionParams().onSelect("CA")

      expect(defaultProps.onAddressChange).toHaveBeenCalledWith({
        ...mockAddress,
        region: "CA",
      })
      expect(mockGoBack).toHaveBeenCalledTimes(1)
    })

    it("switches country, picks its first region and clears the postal code", () => {
      const { getByTestId } = render(<ShippingAddressForm {...defaultProps} />)

      fireEvent(getByTestId("press-Country"), "touchEnd")
      lastSelectionParams().onSelect("CA")

      expect(defaultProps.onAddressChange).toHaveBeenCalledWith({
        ...mockAddress,
        countryCode: "CA",
        region: "ON",
        postalCode: "",
      })
      expect(mockGoBack).toHaveBeenCalledTimes(1)
    })

    it("clears the region when the new country has no regions", () => {
      const { getByTestId } = render(<ShippingAddressForm {...defaultProps} />)

      fireEvent(getByTestId("press-Country"), "touchEnd")
      lastSelectionParams().onSelect("GB")

      expect(defaultProps.onAddressChange).toHaveBeenCalledWith({
        ...mockAddress,
        countryCode: "GB",
        region: "",
        postalCode: "",
      })
    })
  })

  describe("onValidityChange without full name", () => {
    it("ignores empty names when showFullName is false", () => {
      const onValidityChange = jest.fn()
      render(
        <ShippingAddressForm
          {...defaultProps}
          address={{ ...mockAddress, firstName: "", lastName: "" }}
          showFullName={false}
          onValidityChange={onValidityChange}
        />,
      )

      expect(onValidityChange).toHaveBeenCalledWith(true)
    })

    it("reports again when validity flips", () => {
      const onValidityChange = jest.fn()
      const { rerender } = render(
        <ShippingAddressForm {...defaultProps} onValidityChange={onValidityChange} />,
      )

      rerender(
        <ShippingAddressForm
          {...defaultProps}
          address={{ ...mockAddress, line1: "" }}
          onValidityChange={onValidityChange}
        />,
      )

      expect(onValidityChange.mock.calls).toEqual([[true], [false]])
    })
  })
})
