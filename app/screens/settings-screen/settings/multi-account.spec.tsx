import React from "react"
import { fireEvent, render } from "@testing-library/react-native"
import { ThemeProvider } from "@rn-vui/themed"

import theme from "@app/rne-theme/theme"
import { SwitchAccountSetting } from "@app/screens/settings-screen/settings/multi-account"

const mockNavigate = jest.fn()

jest.mock("@react-navigation/native", () => ({
  useNavigation: () => ({ navigate: mockNavigate }),
}))

jest.mock("@app/i18n/i18n-react", () => ({
  useI18nContext: () => ({
    LL: { AccountScreen: { switchAccount: () => "Switch account" } },
  }),
}))

const renderRow = () =>
  render(
    <ThemeProvider theme={theme}>
      <SwitchAccountSetting />
    </ThemeProvider>,
  )

describe("SwitchAccountSetting", () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it("renders the switch account row", () => {
    const { getByText } = renderRow()

    expect(getByText("Switch account")).toBeTruthy()
  })

  it("navigates to the profile screen when tapped", () => {
    const { getByText } = renderRow()

    fireEvent.press(getByText("Switch account"))

    expect(mockNavigate).toHaveBeenCalledTimes(1)
    expect(mockNavigate).toHaveBeenCalledWith("profileScreen")
  })
})
