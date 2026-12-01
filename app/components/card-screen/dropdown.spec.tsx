import React from "react"
import { StyleSheet, Text as RNText } from "react-native"
import { render, fireEvent } from "@testing-library/react-native"

import { DropdownComponent } from "@app/components/card-screen/dropdown"

jest.mock("@rn-vui/themed", () => ({
  Text: (props: React.ComponentProps<typeof RNText>) => <RNText {...props} />,
  useTheme: () => ({
    theme: {
      colors: {
        primary: "#3B82F6",
        grey1: "#999999",
        grey3: "#CCCCCC",
        grey4: "#E0E0E0",
        grey5: "#F5F5F5",
      },
    },
  }),
  makeStyles:
    (factory: (theme: { colors: Record<string, string> }) => Record<string, object>) =>
    () =>
      factory({
        colors: {
          primary: "#3B82F6",
          grey1: "#999999",
          grey3: "#CCCCCC",
          grey4: "#E0E0E0",
          grey5: "#F5F5F5",
        },
      }),
}))

jest.mock("react-native-vector-icons/Ionicons", () => {
  const { View: MockView } =
    jest.requireActual<typeof import("react-native")>("react-native")
  return {
    __esModule: true,
    default: ({ name }: { name: string; size: number; color: string }) => (
      <MockView testID={`icon-${name}`} />
    ),
  }
})

function MockModal({
  children,
  isVisible,
  onModalHide,
  onBackdropPress,
  onBackButtonPress,
}: {
  children: React.ReactNode
  isVisible: boolean
  onModalHide?: () => void
  onBackdropPress?: () => void
  onBackButtonPress?: () => void
}) {
  const { View: MockView, Pressable: MockPressable } =
    jest.requireActual<typeof import("react-native")>("react-native")
  React.useEffect(() => {
    if (!isVisible && onModalHide) onModalHide()
  }, [isVisible, onModalHide])
  return isVisible ? (
    <MockView testID="modal">
      <MockPressable testID="modal-backdrop" onPress={onBackdropPress} />
      <MockPressable testID="modal-back-button" onPress={onBackButtonPress} />
      {children}
    </MockView>
  ) : null
}

jest.mock("react-native-modal", () => ({
  __esModule: true,
  default: MockModal,
}))

type Node = { props: { style?: unknown }; parent: Node | null }

// Walks up from an option label to the row container (the one with the row radius)
const optionRowStyle = (label: Node) => {
  let node: Node | null = label
  while (node) {
    const style = StyleSheet.flatten(node.props.style as object) as
      { borderRadius?: number } | undefined
    if (style?.borderRadius === 10) return style
    node = node.parent
  }
  return undefined
}

describe("DropdownComponent", () => {
  const mockOnValueChange = jest.fn()

  const options = [
    { value: "us", label: "United States" },
    { value: "ca", label: "Canada" },
    { value: "mx", label: "Mexico" },
  ]

  const optionsWithDescriptions = [
    { value: "standard", label: "Standard", description: "5-7 business days" },
    { value: "express", label: "Express", description: "2-3 business days" },
  ]

  const defaultProps = {
    options,
    testID: "dropdown",
  }

  beforeEach(() => {
    jest.clearAllMocks()
  })

  describe("rendering", () => {
    it("renders without crashing", () => {
      const { toJSON } = render(<DropdownComponent {...defaultProps} />)

      expect(toJSON()).toBeTruthy()
    })

    it("displays placeholder when no selectedValue", () => {
      const { getByText } = render(
        <DropdownComponent {...defaultProps} placeholder="Select a country" />,
      )

      expect(getByText("Select a country")).toBeTruthy()
    })

    it("displays selected option label", () => {
      const { getByText } = render(
        <DropdownComponent {...defaultProps} selectedValue="ca" />,
      )

      expect(getByText("Canada")).toBeTruthy()
    })
  })

  describe("modal interaction", () => {
    it("opens modal on press and shows options", () => {
      const { getByTestId, getByText } = render(
        <DropdownComponent {...defaultProps} placeholder="Select a country" />,
      )

      fireEvent.press(getByTestId("dropdown"))

      expect(getByTestId("modal")).toBeTruthy()
      expect(getByText("United States")).toBeTruthy()
      expect(getByText("Canada")).toBeTruthy()
      expect(getByText("Mexico")).toBeTruthy()
    })

    it("calls onValueChange when option selected", () => {
      const { getByTestId, getByText } = render(
        <DropdownComponent
          {...defaultProps}
          placeholder="Select a country"
          onValueChange={mockOnValueChange}
        />,
      )

      fireEvent.press(getByTestId("dropdown"))
      fireEvent.press(getByText("Canada"))

      expect(mockOnValueChange).toHaveBeenCalledWith("ca")
    })
  })

  describe("disabled state", () => {
    it("disables interaction when disabled", () => {
      const { getByTestId, queryByTestId } = render(
        <DropdownComponent
          {...defaultProps}
          disabled={true}
          onValueChange={mockOnValueChange}
        />,
      )

      fireEvent.press(getByTestId("dropdown"))

      expect(queryByTestId("modal")).toBeNull()
    })

    it("disables interaction when loading", () => {
      const { getByTestId, queryByTestId } = render(
        <DropdownComponent
          {...defaultProps}
          loading={true}
          onValueChange={mockOnValueChange}
        />,
      )

      fireEvent.press(getByTestId("dropdown"))

      expect(queryByTestId("modal")).toBeNull()
    })
  })

  describe("option descriptions", () => {
    it("shows option descriptions when provided", () => {
      const { getByTestId, getByText } = render(
        <DropdownComponent
          options={optionsWithDescriptions}
          testID="dropdown"
          placeholder="Select shipping"
        />,
      )

      fireEvent.press(getByTestId("dropdown"))

      expect(getByText("Standard")).toBeTruthy()
      expect(getByText("5-7 business days")).toBeTruthy()
      expect(getByText("Express")).toBeTruthy()
      expect(getByText("2-3 business days")).toBeTruthy()
    })
  })

  describe("selected option", () => {
    it("shows the selected option's description under its label in the field", () => {
      const { getByText, queryByTestId } = render(
        <DropdownComponent
          options={optionsWithDescriptions}
          selectedValue="express"
          testID="dropdown"
        />,
      )

      expect(getByText("Express")).toBeTruthy()
      expect(getByText("2-3 business days")).toBeTruthy()
      expect(queryByTestId("modal")).toBeNull()
    })

    it("styles the field text as a placeholder only while nothing is selected", () => {
      const { getByText, rerender } = render(
        <DropdownComponent {...defaultProps} placeholder="Select a country" />,
      )

      expect(StyleSheet.flatten(getByText("Select a country").props.style)).toEqual({
        color: "#CCCCCC",
      })

      rerender(<DropdownComponent {...defaultProps} selectedValue="mx" />)

      expect(StyleSheet.flatten(getByText("Mexico").props.style)).toEqual({})
    })

    it("falls back to the placeholder when the selected value matches no option", () => {
      const { getByText } = render(
        <DropdownComponent
          {...defaultProps}
          selectedValue="zz"
          placeholder="Select a country"
        />,
      )

      expect(getByText("Select a country")).toBeTruthy()
    })

    it("marks only the selected option with a checkmark and highlight", () => {
      const { getByTestId, getAllByTestId, getAllByText } = render(
        <DropdownComponent {...defaultProps} selectedValue="ca" />,
      )

      fireEvent.press(getByTestId("dropdown"))

      expect(getAllByTestId("icon-checkmark")).toHaveLength(1)
      // The field and the open list both show "Canada"; the last one is the option row
      const canadaRows = getAllByText("Canada")
      expect(optionRowStyle(canadaRows[canadaRows.length - 1])).toMatchObject({
        backgroundColor: "#E0E0E0",
      })
      expect(optionRowStyle(getAllByText("Mexico")[0])).toMatchObject({
        backgroundColor: "#F5F5F5",
      })
    })
  })

  describe("closing without a choice", () => {
    it("closes on backdrop press without reporting a value", () => {
      const { getByTestId, queryByTestId } = render(
        <DropdownComponent {...defaultProps} onValueChange={mockOnValueChange} />,
      )

      fireEvent.press(getByTestId("dropdown"))
      fireEvent.press(getByTestId("modal-backdrop"))

      expect(queryByTestId("modal")).toBeNull()
      expect(mockOnValueChange).not.toHaveBeenCalled()
    })

    it("closes on the hardware back button without reporting a value", () => {
      const { getByTestId, queryByTestId } = render(
        <DropdownComponent {...defaultProps} onValueChange={mockOnValueChange} />,
      )

      fireEvent.press(getByTestId("dropdown"))
      fireEvent.press(getByTestId("modal-back-button"))

      expect(queryByTestId("modal")).toBeNull()
      expect(mockOnValueChange).not.toHaveBeenCalled()
    })

    it("closes after a selection even without an onValueChange handler", () => {
      const { getByTestId, getByText, queryByTestId } = render(
        <DropdownComponent {...defaultProps} />,
      )

      fireEvent.press(getByTestId("dropdown"))
      fireEvent.press(getByText("Mexico"))

      expect(queryByTestId("modal")).toBeNull()
    })

    it("reports a value only once, after the modal has hidden", () => {
      const { getByTestId, getByText } = render(
        <DropdownComponent {...defaultProps} onValueChange={mockOnValueChange} />,
      )

      fireEvent.press(getByTestId("dropdown"))
      fireEvent.press(getByText("Mexico"))
      fireEvent.press(getByTestId("dropdown"))
      fireEvent.press(getByTestId("modal-backdrop"))

      expect(mockOnValueChange).toHaveBeenCalledTimes(1)
      expect(mockOnValueChange).toHaveBeenCalledWith("mx")
    })
  })

  describe("disabled styling", () => {
    it("dims the field to half opacity while loading", () => {
      const { getByTestId } = render(<DropdownComponent {...defaultProps} loading />)

      const field = getByTestId("dropdown").children[0] as unknown as {
        props: { style: object }
      }
      expect(StyleSheet.flatten(field.props.style)).toMatchObject({ opacity: 0.5 })
    })
  })
})
