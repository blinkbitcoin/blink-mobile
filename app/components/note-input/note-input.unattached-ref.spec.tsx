import React from "react"
import { TouchableOpacity } from "react-native"
import { fireEvent, render } from "@testing-library/react-native"

import { ThemeProvider } from "@rn-vui/themed"
import TypesafeI18n from "@app/i18n/i18n-react"
import { loadLocale } from "@app/i18n/i18n-util.sync"
import theme from "@app/rne-theme/theme"

// A TextInput that never attaches its ref leaves textInputRef.current null, the
// only way to reach the guard in focusTextInput.
jest.mock("react-native/Libraries/Components/TextInput/TextInput", () => {
  const RN = jest.requireActual<typeof import("react-native")>("react-native")
  const ReactNs = jest.requireActual<typeof import("react")>("react")
  const RefIgnoringTextInput = ({ testID }: { testID?: string }) =>
    ReactNs.createElement(RN.View, { testID })
  return { __esModule: true, default: RefIgnoringTextInput }
})

jest.mock("@app/components/atomic/galoy-icon", () => ({
  GaloyIcon: () => null,
}))

import { NoteInput } from "@app/components/note-input/note-input"

loadLocale("en")

describe("NoteInput without a mounted text input", () => {
  it("does nothing when the note icon is pressed and there is no input to focus", () => {
    const view = render(
      <ThemeProvider theme={theme}>
        <TypesafeI18n locale="en">
          <NoteInput editable />
        </TypesafeI18n>
      </ThemeProvider>,
    )

    expect(() => fireEvent.press(view.UNSAFE_getByType(TouchableOpacity))).not.toThrow()
    expect(view.getByTestId("add-note")).toBeTruthy()
  })
})
