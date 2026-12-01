import React from "react"
import { render } from "@testing-library/react-native"

import { MenuSelectItem } from "./menu-select-item"

describe("MenuSelectItem", () => {
  it("renders nothing, since MenuSelect only reads its props", () => {
    const { toJSON } = render(
      <MenuSelectItem value="en" testPropId="language-en">
        English
      </MenuSelectItem>,
    )

    expect(toJSON()).toBeNull()
  })
})
