import React from "react"
import { act, fireEvent, render, screen } from "@testing-library/react-native"
import { ThemeProvider } from "@rn-vui/themed"

import theme from "@app/rne-theme/theme"

import { MenuSelect } from "./menu-select"
import { MenuSelectItem } from "./menu-select-item"

const mockGaloyIcon = jest.fn<null, [Record<string, unknown>]>(() => null)

jest.mock("@app/components/atomic/galoy-icon", () => ({
  GaloyIcon: (props: Record<string, unknown>) => {
    mockGaloyIcon(props)
    return null
  },
}))

const renderWithTheme = (ui: React.ReactElement) =>
  render(<ThemeProvider theme={theme}>{ui}</ThemeProvider>)

describe("MenuSelect", () => {
  beforeEach(() => {
    mockGaloyIcon.mockClear()
  })

  it("renders each option and marks only the one matching value as selected", () => {
    renderWithTheme(
      <MenuSelect value="es" onChange={jest.fn()}>
        <MenuSelectItem value="en" testPropId="lang-en">
          English
        </MenuSelectItem>
        <MenuSelectItem value="es" testPropId="lang-es">
          Spanish
        </MenuSelectItem>
        <MenuSelectItem value="de">German</MenuSelectItem>
      </MenuSelect>,
    )

    expect(screen.getByText("English")).toBeTruthy()
    expect(screen.getByText("Spanish")).toBeTruthy()
    expect(screen.getByText("German")).toBeTruthy()
    expect(screen.getByTestId("lang-en")).toBeTruthy()
    expect(screen.getByTestId("lang-es")).toBeTruthy()
    // One check mark, for the selected option only
    expect(mockGaloyIcon).toHaveBeenCalledTimes(1)
    expect(mockGaloyIcon).toHaveBeenCalledWith(
      expect.objectContaining({ name: "check-circle" }),
    )
  })

  it("accepts a single child", () => {
    renderWithTheme(
      <MenuSelect value="en" onChange={jest.fn()}>
        <MenuSelectItem value="en">English</MenuSelectItem>
      </MenuSelect>,
    )

    expect(screen.getByText("English")).toBeTruthy()
    expect(mockGaloyIcon).toHaveBeenCalledTimes(1)
  })

  it("calls onChange with the pressed option's value", async () => {
    const onChange = jest.fn(() => Promise.resolve())
    renderWithTheme(
      <MenuSelect value="en" onChange={onChange}>
        <MenuSelectItem value="en">English</MenuSelectItem>
        <MenuSelectItem value="es">Spanish</MenuSelectItem>
      </MenuSelect>,
    )

    await act(async () => {
      await fireEvent.press(screen.getByText("Spanish"))
    })

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith("es")
  })

  it("ignores presses on the selected option", async () => {
    const onChange = jest.fn(() => Promise.resolve())
    renderWithTheme(
      <MenuSelect value="en" onChange={onChange}>
        <MenuSelectItem value="en">English</MenuSelectItem>
        <MenuSelectItem value="es">Spanish</MenuSelectItem>
      </MenuSelect>,
    )

    await act(async () => {
      await fireEvent.press(screen.getByText("English"))
    })

    expect(onChange).not.toHaveBeenCalled()
  })

  it("blocks other options while one change is in flight, then unblocks", async () => {
    let finish!: () => void
    const firstChange = new Promise<void>((resolve) => {
      finish = resolve
    })
    const onChange = jest
      .fn<Promise<void>, [string]>()
      .mockReturnValueOnce(firstChange)
      .mockResolvedValue(undefined)
    renderWithTheme(
      <MenuSelect value="en" onChange={onChange}>
        <MenuSelectItem value="en">English</MenuSelectItem>
        <MenuSelectItem value="es">Spanish</MenuSelectItem>
        <MenuSelectItem value="de">German</MenuSelectItem>
      </MenuSelect>,
    )

    act(() => {
      fireEvent.press(screen.getByText("Spanish"))
    })
    await act(async () => {
      await fireEvent.press(screen.getByText("German"))
    })

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith("es")

    await act(async () => {
      finish()
      await firstChange
    })
    await act(async () => {
      await fireEvent.press(screen.getByText("German"))
    })

    expect(onChange).toHaveBeenCalledTimes(2)
    expect(onChange).toHaveBeenLastCalledWith("de")
  })
})
