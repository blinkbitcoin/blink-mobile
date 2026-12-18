import React from "react"
import { StyleSheet } from "react-native"
import { render, fireEvent } from "@testing-library/react-native"

import { PasswordInput } from "@app/components/password-input"
import theme from "@app/rne-theme/theme"
import { ContextForScreen } from "../screens/helper"

describe("PasswordInput", () => {
  const defaultProps = {
    label: "Password",
    value: "",
    onChangeText: jest.fn(),
    placeholder: "Enter password",
  }

  beforeEach(() => {
    jest.clearAllMocks()
  })

  it("renders label and placeholder", () => {
    const { getByText, getByPlaceholderText } = render(
      <ContextForScreen>
        <PasswordInput {...defaultProps} />
      </ContextForScreen>,
    )

    expect(getByText("Password")).toBeTruthy()
    expect(getByPlaceholderText("Enter password")).toBeTruthy()
  })

  it("calls onChangeText when typing", () => {
    const onChangeText = jest.fn()
    const { getByPlaceholderText } = render(
      <ContextForScreen>
        <PasswordInput {...defaultProps} onChangeText={onChangeText} />
      </ContextForScreen>,
    )

    fireEvent.changeText(getByPlaceholderText("Enter password"), "mypassword")
    expect(onChangeText).toHaveBeenCalledWith("mypassword")
  })

  it("renders error text when error prop is provided", () => {
    const { getByText } = render(
      <ContextForScreen>
        <PasswordInput {...defaultProps} error="Too short" />
      </ContextForScreen>,
    )

    expect(getByText("Too short")).toBeTruthy()
  })

  it("does not render error text when no error", () => {
    const { queryByText } = render(
      <ContextForScreen>
        <PasswordInput {...defaultProps} />
      </ContextForScreen>,
    )

    expect(queryByText("Too short")).toBeNull()
  })

  it("calls onBlur when the input loses focus", () => {
    const onBlur = jest.fn()
    const { getByPlaceholderText } = render(
      <ContextForScreen>
        <PasswordInput {...defaultProps} onBlur={onBlur} />
      </ContextForScreen>,
    )

    fireEvent(getByPlaceholderText("Enter password"), "blur")
    expect(onBlur).toHaveBeenCalledTimes(1)
  })

  it("does not take typing while disabled", () => {
    const onChangeText = jest.fn()
    const { getByPlaceholderText } = render(
      <ContextForScreen>
        <PasswordInput {...defaultProps} onChangeText={onChangeText} disabled />
      </ContextForScreen>,
    )

    fireEvent.changeText(getByPlaceholderText("Enter password"), "mypassword")
    expect(onChangeText).not.toHaveBeenCalled()
  })

  it("fills the field with surfaceFocused while it is typed in", () => {
    const onBlur = jest.fn()
    const { getByPlaceholderText } = render(
      <ContextForScreen>
        <PasswordInput {...defaultProps} onBlur={onBlur} />
      </ContextForScreen>,
    )
    const input = getByPlaceholderText("Enter password")
    const fill = () =>
      StyleSheet.flatten(input.parent?.parent?.props.style).backgroundColor

    expect(fill()).toBe(theme.lightColors?.surfaceInteractive)

    fireEvent(input, "focus")
    expect(fill()).toBe(theme.lightColors?.surfaceFocused)

    fireEvent(input, "blur")
    expect(fill()).toBe(theme.lightColors?.surfaceInteractive)
    expect(onBlur).toHaveBeenCalledTimes(1)
  })
})
