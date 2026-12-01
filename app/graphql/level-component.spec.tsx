import React from "react"
import { render } from "@testing-library/react-native"
import { MockedProvider } from "@apollo/client/testing/react"

import { createCache } from "@app/graphql/cache"
import { LevelDocument } from "@app/graphql/generated"
import { IsAuthedContextProvider } from "@app/graphql/is-authed-context"
import { LevelContainer } from "@app/graphql/level-component"
import { useLevel } from "@app/graphql/level-context"

let captured: ReturnType<typeof useLevel> | null = null

const Consumer: React.FC = () => {
  captured = useLevel()
  return null
}

type Level = "ZERO" | "ONE" | "TWO" | "THREE"

/** The container reads cache-only, so the level must already sit in the cache. */
const cacheWithLevel = (level?: Level) => {
  const cache = createCache()
  if (level) {
    cache.writeQuery({
      query: LevelDocument,
      data: {
        __typename: "Query",
        me: {
          __typename: "User",
          id: "user-id",
          defaultAccount: { __typename: "ConsumerAccount", id: "account-id", level },
        },
      },
    })
  }
  return cache
}

const renderContainer = ({ isAuthed, level }: { isAuthed: boolean; level?: Level }) =>
  render(
    <MockedProvider mocks={[]} cache={cacheWithLevel(level)}>
      <IsAuthedContextProvider value={isAuthed}>
        <LevelContainer>
          <Consumer />
        </LevelContainer>
      </IsAuthedContextProvider>
    </MockedProvider>,
  )

beforeEach(() => {
  captured = null
})

describe("LevelContainer", () => {
  it("reports an unauthenticated user with nothing cached as NonAuth with no levels", () => {
    renderContainer({ isAuthed: false })

    expect(captured).toEqual({
      isAtLeastLevelZero: false,
      isAtLeastLevelOne: false,
      isAtLeastLevelTwo: false,
      isAtLeastLevelThree: false,
      currentLevel: "NonAuth",
    })
  })

  it("reports an authenticated user whose level is not cached yet as level zero but NonAuth", () => {
    renderContainer({ isAuthed: true })

    expect(captured).toEqual({
      isAtLeastLevelZero: true,
      isAtLeastLevelOne: false,
      isAtLeastLevelTwo: false,
      isAtLeastLevelThree: false,
      currentLevel: "NonAuth",
    })
  })

  it.each([
    { level: "ZERO", atLeastOne: false, atLeastTwo: false, atLeastThree: false },
    { level: "ONE", atLeastOne: true, atLeastTwo: false, atLeastThree: false },
    { level: "TWO", atLeastOne: true, atLeastTwo: true, atLeastThree: false },
    { level: "THREE", atLeastOne: true, atLeastTwo: true, atLeastThree: true },
  ] as const)(
    "derives the flags for an authenticated $level account",
    ({ level, atLeastOne, atLeastTwo, atLeastThree }) => {
      renderContainer({ isAuthed: true, level })

      expect(captured).toEqual({
        isAtLeastLevelZero: true,
        isAtLeastLevelOne: atLeastOne,
        isAtLeastLevelTwo: atLeastTwo,
        isAtLeastLevelThree: atLeastThree,
        currentLevel: level,
      })
    },
  )

  it("reports NonAuth once signed out, even with a level still cached", () => {
    renderContainer({ isAuthed: false, level: "TWO" })

    // Looks off: isAtLeastLevelOne/Two ignore isAuthed, so a stale cached level still counts.
    expect(captured).toEqual({
      isAtLeastLevelZero: false,
      isAtLeastLevelOne: true,
      isAtLeastLevelTwo: true,
      isAtLeastLevelThree: false,
      currentLevel: "NonAuth",
    })
  })
})
