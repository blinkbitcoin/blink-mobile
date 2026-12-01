import React from "react"
import { render } from "@testing-library/react-native"

import { AccountLevel, LevelContextProvider, useLevel } from "@app/graphql/level-context"

let captured: ReturnType<typeof useLevel> | null = null

const Consumer: React.FC = () => {
  captured = useLevel()
  return null
}

beforeEach(() => {
  captured = null
})

describe("AccountLevel", () => {
  it("maps each level to the value the server uses", () => {
    expect(AccountLevel).toEqual({
      NonAuth: "NonAuth",
      Zero: "ZERO",
      One: "ONE",
      Two: "TWO",
      Three: "THREE",
    })
  })
})

describe("useLevel", () => {
  it("defaults to an unauthenticated user with no levels outside a provider", () => {
    render(<Consumer />)

    expect(captured).toEqual({
      isAtLeastLevelZero: false,
      isAtLeastLevelOne: false,
      isAtLeastLevelTwo: false,
      isAtLeastLevelThree: false,
      currentLevel: "NonAuth",
    })
  })

  it("returns the value given by the provider", () => {
    const value = {
      isAtLeastLevelZero: true,
      isAtLeastLevelOne: true,
      isAtLeastLevelTwo: false,
      isAtLeastLevelThree: false,
      currentLevel: AccountLevel.One,
    }

    render(
      <LevelContextProvider value={value}>
        <Consumer />
      </LevelContextProvider>,
    )

    expect(captured).toBe(value)
  })
})
