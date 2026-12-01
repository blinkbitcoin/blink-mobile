import React from "react"
import { Text } from "react-native"

import { act, render, renderHook } from "@testing-library/react-native"
import { ThemeProvider } from "@rn-vui/themed"

import TypesafeI18n from "@app/i18n/i18n-react"
import { i18nObject } from "@app/i18n/i18n-util"
import { loadLocale } from "@app/i18n/i18n-util.sync"
import {
  AccountDeleteContextProvider,
  useAccountDeleteContext,
} from "@app/screens/settings-screen/account/account-delete-context"

loadLocale("en")
const LL = i18nObject("en")

let capturedSetter: ((value: boolean) => void) | undefined

const Child: React.FC = () => {
  const { setAccountIsBeingDeleted } = useAccountDeleteContext()
  capturedSetter = setAccountIsBeingDeleted
  return <Text>settings content</Text>
}

const renderProvider = () =>
  render(
    <ThemeProvider>
      <TypesafeI18n locale="en">
        <AccountDeleteContextProvider>
          <Child />
        </AccountDeleteContextProvider>
      </TypesafeI18n>
    </ThemeProvider>,
  )

describe("AccountDeleteContextProvider", () => {
  beforeEach(() => {
    capturedSetter = undefined
  })

  it("renders its children while no deletion is in progress", () => {
    const { getByText, queryByText } = renderProvider()

    expect(getByText("settings content")).toBeTruthy()
    expect(queryByText(LL.AccountScreen.accountBeingDeleted())).toBeNull()
  })

  it("swaps the children for a closing message once deletion starts", () => {
    const { getByText, queryByText, toJSON } = renderProvider()

    act(() => capturedSetter?.(true))

    expect(getByText(LL.AccountScreen.accountBeingDeleted())).toBeTruthy()
    expect(JSON.stringify(toJSON())).toContain('"type":"ActivityIndicator"')
    expect(queryByText("settings content")).toBeNull()
  })

  it("brings the children back when deletion is called off", () => {
    const { getByText, queryByText } = renderProvider()

    act(() => capturedSetter?.(true))
    // The child unmounted while loading, but the setter it captured is the state setter.
    act(() => capturedSetter?.(false))

    expect(getByText("settings content")).toBeTruthy()
    expect(queryByText(LL.AccountScreen.accountBeingDeleted())).toBeNull()
  })
})

describe("useAccountDeleteContext outside a provider", () => {
  it("hands back a setter that does nothing", () => {
    const { result } = renderHook(() => useAccountDeleteContext())

    expect(() => result.current.setAccountIsBeingDeleted(true)).not.toThrow()
    expect(result.current.setAccountIsBeingDeleted(true)).toBeUndefined()
  })
})
