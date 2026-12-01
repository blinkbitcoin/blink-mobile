import React from "react"
import { ActivityIndicator, StyleSheet, Text as RNText } from "react-native"
import { render, fireEvent } from "@testing-library/react-native"

import { InputField, ValueStyle } from "@app/components/card-screen/input-field"

jest.mock("@rn-vui/themed", () => ({
  Text: (props: React.ComponentProps<typeof RNText>) => <RNText {...props} />,
  makeStyles:
    (
      factory: (
        theme: { colors: Record<string, string> },
        props: object,
      ) => Record<string, object>,
    ) =>
    (props: object) =>
      factory(
        {
          colors: {
            primary: "#000",
            black: "#111",
            grey2: "#666",
            grey3: "#999",
            grey5: "#F5F5F5",
            error: "#E00",
          },
        },
        props,
      ),
  useTheme: () => ({
    theme: {
      colors: {
        primary: "#000",
        grey2: "#666",
        grey3: "#999",
        error: "#E00",
      },
    },
  }),
  Icon: () => null,
}))

jest.mock("@app/i18n/i18n-react", () => ({
  useI18nContext: () => ({
    LL: {
      common: {
        validation: {
          required: () => "This field is required",
          minChars: ({ min }: { min: number }) => `Must be at least ${min} characters`,
        },
      },
    },
  }),
}))

jest.mock("@app/components/atomic/galoy-icon", () => {
  const { View: MockView } =
    jest.requireActual<typeof import("react-native")>("react-native")
  return {
    GaloyIcon: ({ name, color }: { name: string; color: string }) => (
      <MockView testID={`icon-${name}`} accessibilityHint={color} />
    ),
  }
})

const flat = (style: unknown) =>
  StyleSheet.flatten(style as object) as Record<string, unknown>

type TreeNode = { props: { style?: unknown }; parent: TreeNode | null }

// The style of the nearest ancestor (the value row) that sets minHeight
const rowStyle = (node: TreeNode) => {
  let current: TreeNode | null = node.parent
  while (current) {
    const style = flat(current.props.style)
    if (style?.minHeight !== undefined) return style
    current = current.parent
  }
  return undefined
}

describe("InputField", () => {
  const defaultProps = {
    label: "First name",
    value: "Satoshi",
  }

  describe("rendering", () => {
    it("renders without crashing", () => {
      const { toJSON } = render(<InputField {...defaultProps} />)

      expect(toJSON()).toBeTruthy()
    })

    it("displays the label", () => {
      const { getByText } = render(<InputField {...defaultProps} />)

      expect(getByText("First name")).toBeTruthy()
    })

    it("displays the value", () => {
      const { getByText } = render(<InputField {...defaultProps} />)

      expect(getByText("Satoshi")).toBeTruthy()
    })

    it("displays both label and value together", () => {
      const { getByText } = render(<InputField {...defaultProps} />)

      expect(getByText("First name")).toBeTruthy()
      expect(getByText("Satoshi")).toBeTruthy()
    })
  })

  describe("different content", () => {
    it("renders with last name content", () => {
      const { getByText } = render(<InputField label="Last name" value="Nakamoto" />)

      expect(getByText("Last name")).toBeTruthy()
      expect(getByText("Nakamoto")).toBeTruthy()
    })

    it("renders with date of birth content", () => {
      const { getByText } = render(
        <InputField label="Date of birth" value="1971-01-03" />,
      )

      expect(getByText("Date of birth")).toBeTruthy()
      expect(getByText("1971-01-03")).toBeTruthy()
    })

    it("renders with email content", () => {
      const { getByText } = render(
        <InputField label="Email address" value="satoshi@bitcoin.org" />,
      )

      expect(getByText("Email address")).toBeTruthy()
      expect(getByText("satoshi@bitcoin.org")).toBeTruthy()
    })

    it("renders with phone content", () => {
      const { getByText } = render(
        <InputField label="Phone number" value="+1 (555) 123-4567" />,
      )

      expect(getByText("Phone number")).toBeTruthy()
      expect(getByText("+1 (555) 123-4567")).toBeTruthy()
    })
  })

  describe("editable mode", () => {
    it("renders a TextInput when editable", () => {
      const { getByLabelText } = render(
        <InputField label="Full name" value="Satoshi" editable />,
      )

      expect(getByLabelText("Full name")).toBeTruthy()
    })

    it("calls onChangeText when text changes", () => {
      const onChangeText = jest.fn()
      const { getByLabelText } = render(
        <InputField label="Full name" value="Satoshi" onChangeText={onChangeText} />,
      )

      fireEvent.changeText(getByLabelText("Full name"), "Nakamoto")

      expect(onChangeText).toHaveBeenCalledWith("Nakamoto")
    })

    it("displays the label in editable mode", () => {
      const { getByText } = render(
        <InputField label="Address" value="123 Main St" editable />,
      )

      expect(getByText("Address")).toBeTruthy()
    })

    it("calls onBlur with the current value when field loses focus", () => {
      const onBlur = jest.fn()
      const { getByLabelText } = render(
        <InputField label="Amount" value="1000" onBlur={onBlur} />,
      )
      fireEvent.changeText(getByLabelText("Amount"), "2000")
      fireEvent(getByLabelText("Amount"), "blur")
      expect(onBlur).toHaveBeenCalledWith("2000")
    })

    it("shows formatted value when not focused and formatDisplay is provided", () => {
      const { getByDisplayValue } = render(
        <InputField
          label="Limit"
          value="1000"
          editable
          formatDisplay={(v) => `$${Intl.NumberFormat("en-US").format(Number(v))}`}
        />,
      )
      expect(getByDisplayValue("$1,000")).toBeTruthy()
    })

    it("shows raw value when focused and formatDisplay is provided", () => {
      const { getByLabelText, getByDisplayValue } = render(
        <InputField
          label="Limit"
          value="1000"
          editable
          formatDisplay={(v) => `$${Intl.NumberFormat("en-US").format(Number(v))}`}
        />,
      )
      fireEvent(getByLabelText("Limit"), "focus")
      expect(getByDisplayValue("1000")).toBeTruthy()
    })

    it("renders helper text when provided", () => {
      const { getByText } = render(
        <InputField
          label="Amount"
          value="100"
          editable
          helperText="Max $10,000 per day"
        />,
      )
      expect(getByText("Max $10,000 per day")).toBeTruthy()
    })

    it("reserves space for helper text when none provided", () => {
      const { toJSON } = render(<InputField label="Amount" value="100" editable />)
      const tree = JSON.stringify(toJSON())

      expect(tree).toContain('"minHeight":13')
      expect(tree).not.toContain("Max $10,000 per day")
    })
  })

  describe("helper text", () => {
    it("renders helper text in read-only mode when provided", () => {
      const { getByText } = render(
        <InputField label="Name" value="Satoshi" helperText="This is your legal name" />,
      )
      expect(getByText("This is your legal name")).toBeTruthy()
    })

    it("does not render helper text in read-only mode when not provided", () => {
      const { queryByText } = render(<InputField label="Name" value="Satoshi" />)
      expect(queryByText("This is your legal name")).toBeNull()
    })
  })

  describe("edge cases", () => {
    it("renders with empty value", () => {
      const { getByText } = render(<InputField label="First name" value="" />)

      expect(getByText("First name")).toBeTruthy()
    })

    it("renders with long value", () => {
      const longValue = "This is a very long value that should still render correctly"
      const { getByText } = render(<InputField label="Description" value={longValue} />)

      expect(getByText(longValue)).toBeTruthy()
    })

    it("renders with special characters in value", () => {
      const { getByText } = render(<InputField label="Name" value="José García-López" />)

      expect(getByText("José García-López")).toBeTruthy()
    })

    it("renders with numbers in value", () => {
      const { getByText } = render(<InputField label="ID" value="123456789" />)

      expect(getByText("123456789")).toBeTruthy()
    })
  })

  describe("rerender", () => {
    it("updates label when prop changes", () => {
      const { getByText, queryByText, rerender } = render(
        <InputField {...defaultProps} />,
      )

      expect(getByText("First name")).toBeTruthy()

      rerender(<InputField label="Last name" value="Satoshi" />)

      expect(getByText("Last name")).toBeTruthy()
      expect(queryByText("First name")).toBeNull()
    })

    it("updates value when prop changes", () => {
      const { getByText, queryByText, rerender } = render(
        <InputField {...defaultProps} />,
      )

      expect(getByText("Satoshi")).toBeTruthy()

      rerender(<InputField label="First name" value="Nakamoto" />)

      expect(getByText("Nakamoto")).toBeTruthy()
      expect(queryByText("Satoshi")).toBeNull()
    })

    it("updates both label and value when props change", () => {
      const { getByText, rerender } = render(<InputField {...defaultProps} />)

      expect(getByText("First name")).toBeTruthy()
      expect(getByText("Satoshi")).toBeTruthy()

      rerender(<InputField label="Email" value="test@example.com" />)

      expect(getByText("Email")).toBeTruthy()
      expect(getByText("test@example.com")).toBeTruthy()
    })
  })

  describe("editable detection", () => {
    it("is read-only when neither editable, onBlur nor onChangeText is given", () => {
      const { queryByLabelText, getByText } = render(
        <InputField label="Name" value="Hal" />,
      )

      expect(queryByLabelText("Name")).toBeNull()
      expect(getByText("Hal")).toBeTruthy()
    })

    it("becomes editable from onBlur alone", () => {
      const { getByLabelText } = render(
        <InputField label="Name" value="Hal" onBlur={jest.fn()} />,
      )

      expect(getByLabelText("Name").props.value).toBe("Hal")
    })

    it("uses the label as placeholder unless one is given", () => {
      const { getByLabelText, rerender } = render(
        <InputField label="City" value="" editable />,
      )

      expect(getByLabelText("City").props.placeholder).toBe("City")

      rerender(<InputField label="City" value="" editable placeholder="e.g. Berlin" />)

      expect(getByLabelText("City").props.placeholder).toBe("e.g. Berlin")
    })

    it("passes the keyboard type through", () => {
      const { getByLabelText } = render(
        <InputField label="Zip" value="" editable keyboardType="number-pad" />,
      )

      expect(getByLabelText("Zip").props.keyboardType).toBe("number-pad")
    })
  })

  describe("syncing the value prop", () => {
    it("adopts a new value prop while not focused", () => {
      const { getByLabelText, rerender } = render(
        <InputField label="Name" value="Hal" editable />,
      )

      rerender(<InputField label="Name" value="Finney" editable />)

      expect(getByLabelText("Name").props.value).toBe("Finney")
    })

    it("keeps what the user typed while focused", () => {
      const { getByLabelText, rerender } = render(
        <InputField label="Name" value="Hal" editable />,
      )

      fireEvent(getByLabelText("Name"), "focus")
      fireEvent.changeText(getByLabelText("Name"), "Typed")
      rerender(<InputField label="Name" value="Finney" editable />)

      expect(getByLabelText("Name").props.value).toBe("Typed")
    })

    it("ignores value prop changes while disabled", () => {
      const { getByLabelText, rerender } = render(
        <InputField label="Name" value="Hal" editable disabled />,
      )

      rerender(<InputField label="Name" value="Finney" editable disabled />)

      expect(getByLabelText("Name").props.value).toBe("Hal")
      expect(getByLabelText("Name").props.editable).toBe(false)
    })
  })

  describe("validation", () => {
    it("shows no error before the user has typed or blurred", () => {
      const { queryByText } = render(
        <InputField label="Name" value="" editable required />,
      )

      expect(queryByText("This field is required")).toBeNull()
    })

    it("flags a required field left empty after blur", () => {
      const { getByLabelText, getByText, getByTestId } = render(
        <InputField label="Name" value="   " editable required />,
      )

      fireEvent(getByLabelText("Name"), "blur")

      expect(getByText("This field is required")).toBeTruthy()
      expect(getByTestId("icon-warning-circle").props.accessibilityHint).toBe("#E00")
      expect(flat(getByText("This field is required").props.style).color).toBe("#E00")
    })

    it("flags a value shorter than minLength after typing", () => {
      const { getByLabelText, getByText } = render(
        <InputField label="Name" value="" editable minLength={3} />,
      )

      fireEvent.changeText(getByLabelText("Name"), " ab ")

      expect(getByText("Must be at least 3 characters")).toBeTruthy()
    })

    it("does not apply minLength to an empty value", () => {
      const validate = jest.fn(() => undefined)
      const { getByLabelText, queryByText } = render(
        <InputField label="Name" value="x" editable minLength={3} validate={validate} />,
      )

      fireEvent.changeText(getByLabelText("Name"), "")

      expect(queryByText("Must be at least 3 characters")).toBeNull()
      expect(validate).toHaveBeenCalledWith("")
    })

    it("runs the custom validator on the trimmed value and shows its message", () => {
      const validate = jest.fn((v: string) => (v === "bad" ? "Not allowed" : undefined))
      const { getByLabelText, getByText } = render(
        <InputField label="Name" value="" editable validate={validate} />,
      )

      fireEvent.changeText(getByLabelText("Name"), "  bad  ")

      expect(validate).toHaveBeenLastCalledWith("bad")
      expect(getByText("Not allowed")).toBeTruthy()
    })

    it("shows the helper text when validation passes", () => {
      const { getByLabelText, getByText, queryByTestId } = render(
        <InputField label="Name" value="" editable helperText="Your legal name" />,
      )

      fireEvent.changeText(getByLabelText("Name"), "Hal")

      expect(getByText("Your legal name")).toBeTruthy()
      expect(queryByTestId("icon-warning-circle")).toBeNull()
      expect(flat(getByText("Your legal name").props.style).color).toBe("#111")
    })

    it("prefers an external errorMessage over its own rules once touched", () => {
      const { getByLabelText, getByText, queryByText, rerender } = render(
        <InputField
          label="Name"
          value=""
          editable
          required
          errorMessage="Server says no"
        />,
      )

      expect(queryByText("Server says no")).toBeNull()

      fireEvent(getByLabelText("Name"), "blur")

      expect(getByText("Server says no")).toBeTruthy()
      expect(queryByText("This field is required")).toBeNull()

      rerender(<InputField label="Name" value="" editable required errorMessage="" />)

      // An empty external message suppresses the error and falls back to no helper text
      expect(queryByText("This field is required")).toBeNull()
      expect(queryByText("Server says no")).toBeNull()
    })

    it("validates the value prop once the field has turned read-only", () => {
      const { getByLabelText, rerender, getByText } = render(
        <InputField label="Name" value="ok" editable required helperText="hint" />,
      )

      fireEvent(getByLabelText("Name"), "blur")
      rerender(<InputField label="Name" value="" required helperText="hint" />)

      // Read-only mode only renders helperText, but the error colours it
      expect(flat(getByText("hint").props.style).color).toBe("#E00")
    })

    it("marks the field as an error from the error prop alone", () => {
      const { getByText, getByTestId } = render(
        <InputField label="Name" value="Hal" editable error helperText="Check this" />,
      )

      expect(getByTestId("icon-warning-circle")).toBeTruthy()
      expect(flat(getByText("Check this").props.style).color).toBe("#E00")
    })
  })

  describe("trailing adornment", () => {
    it("shows the right icon in the primary colour", () => {
      const { getByTestId } = render(
        <InputField label="Name" value="Hal" editable rightIcon="pencil" />,
      )

      expect(getByTestId("icon-pencil").props.accessibilityHint).toBe("#000")
    })

    it("shows a spinner instead of the icon while loading", () => {
      const ui = render(
        <InputField label="Name" value="Hal" editable loading rightIcon="pencil" />,
      )

      expect(ui.queryByTestId("icon-pencil")).toBeNull()
      expect(ui.UNSAFE_getAllByType(ActivityIndicator)).toHaveLength(1)
    })

    it("dims the input row when disabled", () => {
      const { getByLabelText } = render(
        <InputField label="Name" value="Hal" editable disabled />,
      )

      expect(rowStyle(getByLabelText("Name"))).toMatchObject({
        minHeight: 50,
        opacity: 0.5,
      })
    })
  })

  describe("read-only press", () => {
    it("wraps the value in a button that calls onPress", () => {
      const onPress = jest.fn()
      const { getByRole, getByTestId } = render(
        <InputField
          label="Country"
          value="US"
          onPress={onPress}
          rightIcon="caret-down"
        />,
      )

      fireEvent.press(getByRole("button", { name: "Country" }))

      expect(onPress).toHaveBeenCalledTimes(1)
      expect(getByTestId("icon-caret-down")).toBeTruthy()
    })

    it("has no button when onPress is not given", () => {
      const { queryByRole } = render(<InputField label="Country" value="US" />)

      expect(queryByRole("button")).toBeNull()
    })

    it("forwards testID to the container in both modes", () => {
      const { getByTestId, rerender } = render(
        <InputField label="Country" value="US" testID="field" />,
      )
      expect(getByTestId("field")).toBeTruthy()

      rerender(<InputField label="Country" value="US" editable testID="field" />)
      expect(getByTestId("field")).toBeTruthy()
    })
  })

  describe("value styles", () => {
    const valueStyleOf = (ui: React.ReactElement) =>
      flat(render(ui).getByText("V").props.style)

    it("renders bold default values in black", () => {
      expect(valueStyleOf(<InputField label="L" value="V" />)).toMatchObject({
        color: "#111",
        fontSize: 14,
        fontWeight: "700",
        lineHeight: 20,
      })
    })

    it("renders regular values in grey", () => {
      expect(
        valueStyleOf(<InputField label="L" value="V" valueStyle={ValueStyle.Regular} />),
      ).toMatchObject({
        color: "#666",
        fontSize: 16,
        fontWeight: "400",
        lineHeight: 22,
      })
    })

    it("renders large values bigger and taller", () => {
      const ui = render(
        <InputField label="L" value="V" size="large" valueStyle={ValueStyle.Regular} />,
      )

      expect(flat(ui.getByText("V").props.style)).toMatchObject({
        color: "#111",
        fontSize: 18,
        fontWeight: "400",
        lineHeight: 24,
      })
      expect(rowStyle(ui.getByText("V"))).toMatchObject({
        minHeight: 52,
        paddingVertical: 14,
      })
    })

    it("uses the compact container by default", () => {
      const ui = render(<InputField label="L" value="V" />)

      expect(rowStyle(ui.getByText("V"))).toMatchObject({
        minHeight: 50,
        paddingVertical: 5,
      })
    })
  })
})
