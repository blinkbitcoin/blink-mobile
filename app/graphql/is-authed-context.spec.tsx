import React from "react"
import { Text } from "react-native"
import { render, screen } from "@testing-library/react-native"

import { IsAuthedContextProvider, useIsAuthed } from "@app/graphql/is-authed-context"

const Consumer: React.FC = () => <Text>{useIsAuthed() ? "authed" : "anonymous"}</Text>

describe("useIsAuthed", () => {
  it("is false outside a provider", () => {
    render(<Consumer />)

    expect(screen.getByText("anonymous")).toBeTruthy()
  })

  it("returns the value given by the provider", () => {
    render(
      <IsAuthedContextProvider value={true}>
        <Consumer />
      </IsAuthedContextProvider>,
    )

    expect(screen.getByText("authed")).toBeTruthy()
  })
})
