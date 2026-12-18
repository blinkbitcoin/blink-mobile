import React from "react"
import type { ReactTestInstance } from "react-test-renderer"
import { AccessibilityInfo, StyleSheet } from "react-native"
import { act, fireEvent, render, waitFor, within } from "@testing-library/react-native"

import { SUBMITTABLE_PLACE_CATEGORIES, formatCoordinates } from "@app/btcmap"
import { GaloyErrorBox } from "@app/components/atomic/galoy-error-box"
import { AddPlacePanel } from "@app/components/map-component/add-place-panel"
import { loadLocale } from "@app/i18n/i18n-util.sync"

import { ContextForScreen } from "../../screens/helper"

const LOCATION = { latitude: 13.496743, longitude: -89.439462 }

const onSubmit = jest.fn<Promise<string | null>, [unknown]>()
const onClose = jest.fn()

type SheetProps = React.ComponentProps<typeof AddPlacePanel>

const sheet = (props: Partial<SheetProps> = {}) => (
  <ContextForScreen>
    <AddPlacePanel location={LOCATION} onSubmit={onSubmit} onClose={onClose} {...props} />
  </ContextForScreen>
)

const renderSheet = (props: Partial<SheetProps> = {}) => render(sheet(props))

/** Everything the helpers below touch: the form is reached by test id throughout. */
type Queries = Pick<ReturnType<typeof renderSheet>, "getByTestId">

/** The text box inside one of the form's labelled fields, which carry the test id. */
const field = (getByTestId: Queries["getByTestId"], testID: string) =>
  getByTestId(testID).find((node) => (node.type as unknown) === "TextInput")

/** The colour of the outline round a field's box: the error colour, or transparent. */
const outline = (getByTestId: Queries["getByTestId"], testID: string) => {
  let node: ReactTestInstance | null = field(getByTestId, testID).parent
  while (node && (node.type as unknown) !== "View") node = node.parent
  return node && StyleSheet.flatten(node.props.style).borderColor
}

/** The handler a press on this element reaches, held on whichever ancestor owns it. */
const pressHandler = (element: ReactTestInstance): (() => void) => {
  let node: ReactTestInstance | null = element
  while (node && typeof node.props.onPress !== "function") node = node.parent
  if (!node) throw new Error("nothing handles a press here")
  return node.props.onPress
}

// One tap: every category is a chip on the second step, so there is no list to
// open first. The caller has to be on that step already.
const chooseCategory = ({ getByTestId }: Queries, category: string) => {
  fireEvent.press(getByTestId(`place-category-${category}`))
}

/** Answers the first step and moves on to the categories. */
const continueToCategories = ({ getByTestId }: Queries, name = "Hope House") => {
  fireEvent.changeText(field(getByTestId, "place-name-input"), name)
  fireEvent.press(getByTestId("continue-place"))
}

/** Which chip is answering the question, read the way a screen reader reads it. */
const isSelected = (chip: ReactTestInstance) =>
  Boolean(chip.props.accessibilityState?.checked)

/** Both steps answered, left standing on the one that sends. */
const fillInForm = (queries: Queries) => {
  continueToCategories(queries)
  chooseCategory(queries, "cafes")
}

beforeEach(() => {
  jest.clearAllMocks()
  onSubmit.mockResolvedValue(null)
  loadLocale("en")
})

describe("AddPlacePanel", () => {
  it("shows where the pin is pointing", async () => {
    // The form is the only place the coordinates are readable, so a pin left in
    // the wrong street can still be caught before it is submitted.
    const { getByText } = renderSheet()

    await waitFor(() => expect(getByText("13.496743, -89.439462")).toBeTruthy())
  })

  it("ends every row of the first step in a pencil, so they read as editable", async () => {
    const { getAllByTestId, getByTestId } = renderSheet()

    await waitFor(() => expect(getByTestId("place-name-input")).toBeTruthy())

    // The location, the name, and the two optional details.
    expect(getAllByTestId("icon-pencil")).toHaveLength(4)
  })

  it("follows the map, since the map is on screen and being panned", async () => {
    // The pin is aimed while this is open, so a row still naming where the map
    // was when the form opened would be describing a different place than the
    // one about to be submitted.
    const { getByText, rerender } = renderSheet()

    await waitFor(() => expect(getByText("13.496743, -89.439462")).toBeTruthy())

    rerender(sheet({ location: { latitude: 13.5, longitude: -89.44 } }))

    await waitFor(() => expect(getByText("13.500000, -89.440000")).toBeTruthy())
  })

  it("submits where the pin was by Continue, not where it was when the form opened", async () => {
    const { getByTestId, rerender } = renderSheet()

    await waitFor(() => expect(getByTestId("place-name-input")).toBeTruthy())
    // Aimed while the first step is up, which is what the first step is for.
    rerender(sheet({ location: { latitude: 13.5, longitude: -89.44 } }))
    fillInForm({ getByTestId })
    fireEvent.press(getByTestId("submit-place"))

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({
        name: "Hope House",
        category: "cafes",
        latitude: 13.5,
        longitude: -89.44,
      }),
    )
  })

  it("will not move past the first step without a name", async () => {
    const { getByTestId, queryByTestId } = renderSheet()

    await waitFor(() => expect(getByTestId("continue-place")).toBeTruthy())
    fireEvent.press(getByTestId("continue-place"))

    // Still on the details: there are no categories to be seen.
    expect(queryByTestId("place-category-cafes")).toBeNull()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it("will not move on for a name that is only spaces", async () => {
    const { getByTestId, queryByTestId } = renderSheet()

    fireEvent.changeText(field(getByTestId, "place-name-input"), "   ")
    fireEvent.press(getByTestId("continue-place"))

    expect(queryByTestId("place-category-cafes")).toBeNull()
  })

  it("will not submit a place with no category", async () => {
    const { getByTestId } = renderSheet()

    await waitFor(() => expect(getByTestId("place-name-input")).toBeTruthy())
    continueToCategories({ getByTestId })
    fireEvent.press(getByTestId("submit-place"))

    expect(onSubmit).not.toHaveBeenCalled()
  })

  it("does not offer the catch-all category", () => {
    // "other" is a filter bucket for unrecognised icons, not a description of
    // a place — a submission under it would tell BTC Map nothing.
    const { getByTestId, queryByTestId } = renderSheet()

    continueToCategories({ getByTestId })

    // Anchored on a category that is offered: without it the absence below
    // would also pass on a form that drew no chips at all.
    expect(getByTestId("place-category-cafes")).toBeTruthy()
    expect(queryByTestId("place-category-other")).toBeNull()
  })

  it("says on the button that there is still something missing", async () => {
    // Disabled and translucent is the whole explanation, so it has to reach a
    // screen reader as well as an eye.
    const { getByTestId } = renderSheet()

    continueToCategories({ getByTestId })

    await waitFor(() =>
      expect(getByTestId("submit-place").props.accessibilityState).toMatchObject({
        disabled: true,
      }),
    )

    chooseCategory({ getByTestId }, "cafes")

    await waitFor(() =>
      expect(getByTestId("submit-place").props.accessibilityState).toMatchObject({
        disabled: false,
      }),
    )
  })

  it("submits the place once it has a name, a category and a pin", async () => {
    const { getByTestId } = renderSheet()

    await waitFor(() => expect(getByTestId("place-name-input")).toBeTruthy())
    fillInForm({ getByTestId })
    fireEvent.press(getByTestId("submit-place"))

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({
        name: "Hope House",
        category: "cafes",
        latitude: LOCATION.latitude,
        longitude: LOCATION.longitude,
      }),
    )
  })

  it("sends once no matter how often submit is tapped while a send is in flight", async () => {
    // The send is a network round trip; without the guard each tap would fire
    // its own mutation and stack its own toast.
    // Answered with a failure, since that is the answer the button comes back
    // from — a sent place takes the panel away with the button still locked.
    let resolveSend: (() => void) | undefined
    onSubmit.mockImplementation(
      () =>
        new Promise<string | null>((resolve) => {
          resolveSend = () => resolve("Too many places sent today.")
        }),
    )
    const { getByTestId } = renderSheet()

    await waitFor(() => expect(getByTestId("place-name-input")).toBeTruthy())
    fillInForm({ getByTestId })
    fireEvent.press(getByTestId("submit-place"))
    fireEvent.press(getByTestId("submit-place"))
    fireEvent.press(getByTestId("submit-place"))

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))

    resolveSend?.()
    await waitFor(() =>
      expect(getByTestId("submit-place").props.accessibilityState).toMatchObject({
        disabled: false,
      }),
    )
  })

  it("leaves the pin behind on the step that sends", async () => {
    // The row that showed it is on the details step, and the send is on the
    // categories one. Nothing freezes it during a send any more because there
    // is nothing on screen to freeze — see the sheet's own note.
    const { getByTestId, queryByText } = renderSheet()

    continueToCategories({ getByTestId })

    expect(queryByText("13.496743, -89.439462")).toBeNull()
  })

  it("says on the form itself why the place did not go", async () => {
    // Beside the button that would retry it, and beside everything that was
    // typed — a toast would put the reason at the other end of the screen from
    // both, and take it away again before the retry.
    onSubmit.mockResolvedValue("Too many places sent today. Try again tomorrow.")
    const { getByTestId, getByText } = renderSheet()

    await waitFor(() => expect(getByTestId("place-name-input")).toBeTruthy())
    fillInForm({ getByTestId })
    fireEvent.press(getByTestId("submit-place"))

    await waitFor(() =>
      expect(getByText("Too many places sent today. Try again tomorrow.")).toBeTruthy(),
    )
    // And the form is still there to retry or correct.
    expect(getByTestId("submit-place")).toBeTruthy()
  })

  it("takes the last failure off the form when the place goes", async () => {
    // Leaving it up would have a place that has just been sent still reading as
    // one that could not be.
    onSubmit.mockResolvedValueOnce("Too many places sent today.")
    const { getByTestId, queryByTestId } = renderSheet()

    await waitFor(() => expect(getByTestId("place-name-input")).toBeTruthy())
    fillInForm({ getByTestId })
    fireEvent.press(getByTestId("submit-place"))

    await waitFor(() => expect(getByTestId("place-submission-error")).toBeTruthy())

    onSubmit.mockResolvedValue(null)
    fireEvent.press(getByTestId("submit-place"))

    await waitFor(() => expect(queryByTestId("place-submission-error")).toBeNull())
  })

  it("slides out once the place has gone, the same way the X takes it", async () => {
    const { getByTestId } = renderSheet()

    await waitFor(() => expect(getByTestId("place-name-input")).toBeTruthy())
    fillInForm({ getByTestId })
    fireEvent.press(getByTestId("submit-place"))
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))

    // Still on screen while the exit plays, rather than taken off the map in
    // the frame the answer arrived.
    expect(getByTestId("add-place-panel")).toBeTruthy()
    expect(onClose).not.toHaveBeenCalled()

    await waitFor(() => expect(onClose).toHaveBeenCalled())
  })

  it("does not send the place again while it slides out", async () => {
    // The attempt is open until the slide-out reports, so a second send in
    // that window would reuse the submission id — which BTC Map takes as an
    // edit of the place it has just accepted.
    const { getByTestId } = renderSheet()

    await waitFor(() => expect(getByTestId("place-name-input")).toBeTruthy())
    fillInForm({ getByTestId })
    fireEvent.press(getByTestId("submit-place"))
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
    fireEvent.press(getByTestId("submit-place"))

    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(onSubmit).toHaveBeenCalledTimes(1)
  })

  it("reads a failure out on both platforms, not just Android's live region", async () => {
    const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility")
    onSubmit.mockResolvedValue("Too many places sent today.")
    const { getByTestId } = renderSheet()

    await waitFor(() => expect(getByTestId("place-name-input")).toBeTruthy())
    fillInForm({ getByTestId })
    fireEvent.press(getByTestId("submit-place"))

    await waitFor(() =>
      expect(announce).toHaveBeenCalledWith("Too many places sent today."),
    )
    announce.mockRestore()
  })

  it("slides out on the X rather than vanishing from under the map", async () => {
    const { getByTestId } = renderSheet()

    await waitFor(() => expect(getByTestId("place-name-input")).toBeTruthy())
    fireEvent.press(getByTestId("close-add-place"))

    // Still on screen and still holding its share of the layout while the exit
    // plays, which is exactly what a drag away gets. Reporting the close here
    // would take the panel off in the frame the X was pressed and snap the map
    // back to full height under it.
    expect(getByTestId("add-place-panel")).toBeTruthy()
    expect(onClose).not.toHaveBeenCalled()

    // The sheet reports it once there is nothing left on screen to take away.
    await waitFor(() => expect(onClose).toHaveBeenCalled())
  })

  it("holds the pin still once Continue has been pressed", async () => {
    // The map above stays pannable throughout, and the coordinate row is on the
    // step behind this one. Without the freeze a brush of the map while
    // reaching for a chip would send a place the user never read, with nothing
    // on the panel disagreeing.
    const { getByTestId, rerender } = renderSheet()

    await waitFor(() => expect(getByTestId("place-name-input")).toBeTruthy())
    fillInForm({ getByTestId })

    rerender(sheet({ location: { latitude: 13.5, longitude: -89.44 } }))
    fireEvent.press(getByTestId("submit-place"))

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({
        name: "Hope House",
        category: "cafes",
        latitude: 13.496743,
        longitude: -89.439462,
      }),
    )
  })

  it("tells the map where the place was fixed, and when it is let go", async () => {
    // The map draws the pin, and after Continue a crosshair asking to be moved
    // would be moving nothing — so it has to hear when that happens.
    const onPin = jest.fn()
    const { getByTestId } = renderSheet({ onPin })

    await waitFor(() => expect(getByTestId("place-name-input")).toBeTruthy())
    continueToCategories({ getByTestId })
    expect(onPin).toHaveBeenLastCalledWith(LOCATION)

    fireEvent.press(getByTestId("back-to-place-details"))
    expect(onPin).toHaveBeenLastCalledWith(null)
  })

  it("lets the pin go again on the way back to the details", async () => {
    // The row that shows it is on screen once more, so it follows the map
    // again — and Continue is what commits the new one.
    const { getByTestId, getByText, rerender } = renderSheet()

    await waitFor(() => expect(getByTestId("place-name-input")).toBeTruthy())
    fillInForm({ getByTestId })

    fireEvent.press(getByTestId("back-to-place-details"))
    rerender(sheet({ location: { latitude: 13.5, longitude: -89.44 } }))
    await waitFor(() => expect(getByText("13.500000, -89.440000")).toBeTruthy())

    fireEvent.press(getByTestId("continue-place"))
    fireEvent.press(getByTestId("submit-place"))

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({
        name: "Hope House",
        category: "cafes",
        latitude: 13.5,
        longitude: -89.44,
      }),
    )
  })

  it("leaves the failure up when the map is merely panned", async () => {
    // Moving the pin used to be a deliberate trip back to the map, and it took
    // the failure off with it. The map is now under the form at all times, so
    // the same rule would let an idle nudge wipe a message before it has been
    // read. It goes on the next send instead.
    onSubmit.mockResolvedValue("Too many places sent today.")
    const { getByTestId, rerender } = renderSheet()

    await waitFor(() => expect(getByTestId("place-name-input")).toBeTruthy())
    fillInForm({ getByTestId })
    fireEvent.press(getByTestId("submit-place"))

    await waitFor(() => expect(getByTestId("place-submission-error")).toBeTruthy())

    rerender(sheet({ location: { latitude: 13.5, longitude: -89.44 } }))

    expect(getByTestId("place-submission-error")).toBeTruthy()
  })

  it("takes the last failure off when the place itself is edited", async () => {
    // Same reason as the pin: the failure described the place as it stood, so
    // once the name or the category changes it is accusing a place that no
    // longer exists.
    onSubmit.mockResolvedValue("Too many places sent today.")
    const { getByTestId, queryByTestId } = renderSheet()

    await waitFor(() => expect(getByTestId("place-name-input")).toBeTruthy())
    fillInForm({ getByTestId })
    fireEvent.press(getByTestId("submit-place"))

    await waitFor(() => expect(getByTestId("place-submission-error")).toBeTruthy())

    chooseCategory({ getByTestId }, "bars")
    await waitFor(() => expect(queryByTestId("place-submission-error")).toBeNull())

    // And stepping back off the send takes it down too: it described a send
    // that was made from a form the user has now left.
    fireEvent.press(getByTestId("submit-place"))
    await waitFor(() => expect(getByTestId("place-submission-error")).toBeTruthy())

    fireEvent.press(getByTestId("back-to-place-details"))
    // Read on the step that draws it: the error is only rendered on the step
    // that sends, so being off the step is not on its own proof it was taken
    // down. Coming back to the categories is where it would still be showing.
    fireEvent.press(getByTestId("continue-place"))
    expect(queryByTestId("place-submission-error")).toBeNull()
  })

  it("lets a mis-tapped category be swapped for another", async () => {
    // Every chip stays on screen, so the answer being given is which one reads
    // as selected — and only one of them may.
    const { getByTestId } = renderSheet()

    continueToCategories({ getByTestId })
    await waitFor(() => expect(getByTestId("place-category-cafes")).toBeTruthy())
    fireEvent.press(getByTestId("place-category-cafes"))

    await waitFor(() =>
      expect(isSelected(getByTestId("place-category-cafes"))).toBe(true),
    )

    fireEvent.press(getByTestId("place-category-bars"))

    await waitFor(() => expect(isSelected(getByTestId("place-category-bars"))).toBe(true))
    expect(isSelected(getByTestId("place-category-cafes"))).toBe(false)
  })

  it("offers the categories as one radio group, so a screen reader counts them", async () => {
    // Read off the props rather than queried by role: the group is not itself
    // a focusable element — making it one would hide the chips inside it from
    // VoiceOver — and role queries only match focusable ones.
    const { getByTestId } = renderSheet()
    continueToCategories({ getByTestId })

    const group = getByTestId("place-categories")
    expect(group.props.accessibilityRole).toBe("radiogroup")
    expect(group.props.accessibilityLabel).toBe("Category")
    for (const option of SUBMITTABLE_PLACE_CATEGORIES) {
      expect(getByTestId(`place-category-${option}`).props.accessibilityRole).toBe(
        "radio",
      )
    }
  })

  it("takes a category back off when its own chip is tapped again", async () => {
    // There is no empty row to pick in a set of chips the way there is in a
    // list, so the chip that is on has to be the way back off it.
    const { getByTestId } = renderSheet()

    continueToCategories({ getByTestId })
    fireEvent.press(getByTestId("place-category-cafes"))

    await waitFor(() => expect(getByTestId("submit-place")).not.toBeDisabled())

    fireEvent.press(getByTestId("place-category-cafes"))

    expect(isSelected(getByTestId("place-category-cafes"))).toBe(false)
    // And with no category there is nothing to send again.
    await waitFor(() => expect(getByTestId("submit-place")).toBeDisabled())
  })

  it("keeps what has been typed while the pin is moved", async () => {
    // Panning is a correction, not a restart: retyping the name to fix the pin
    // would make moving it not worth doing.
    const { getByTestId, getByText, rerender } = renderSheet()

    await waitFor(() => expect(getByTestId("place-name-input")).toBeTruthy())
    fillInForm({ getByTestId })

    rerender(sheet({ location: { latitude: 13.5, longitude: -89.44 } }))

    await waitFor(() =>
      expect(isSelected(getByTestId("place-category-cafes"))).toBe(true),
    )

    // And the name is still there behind the step that was left.
    fireEvent.press(getByTestId("back-to-place-details"))
    expect(field(getByTestId, "place-name-input").props.value).toBe("Hope House")
    expect(getByText("13.500000, -89.440000")).toBeTruthy()
  })

  it("goes back to the details without losing the category already chosen", async () => {
    // Coming back to fix a typo in the name should not cost the answer to the
    // question after it.
    const { getByTestId } = renderSheet()

    fillInForm({ getByTestId })
    fireEvent.press(getByTestId("back-to-place-details"))

    fireEvent.changeText(field(getByTestId, "place-name-input"), "Hope House Café")
    fireEvent.press(getByTestId("continue-place"))

    expect(isSelected(getByTestId("place-category-cafes"))).toBe(true)
  })

  it("offers no way back from the first step, which has nothing behind it", () => {
    const { queryByTestId } = renderSheet()

    expect(queryByTestId("back-to-place-details")).toBeNull()
  })
  it("names the two steps by what each one asks for", async () => {
    // The button is the only thing that says which step this is, so it has to
    // say something different on each.
    const { getByTestId, getByText } = renderSheet()

    expect(getByText("Suggest business")).toBeTruthy()
    expect(getByTestId("continue-place").props.accessibilityLabel).toBe("Continue")

    continueToCategories({ getByTestId })

    expect(getByTestId("submit-place").props.accessibilityLabel).toBe("Submit request")
  })

  describe("for screen readers", () => {
    afterEach(() => {
      jest.restoreAllMocks()
    })

    it("gives the X and the back arrow a 48 target, Android's minimum and over iOS's 44", () => {
      const { getByTestId } = renderSheet()
      continueToCategories({ getByTestId })

      for (const [testID, iconSize] of [
        ["close-add-place", 24],
        ["back-to-place-details", 20],
      ] as const) {
        const button = getByTestId(testID)
        // The drawn icon is the button's only child, so its box is the icon's.
        const slop = button.props.hitSlop
        expect(iconSize + slop * 2).toBeGreaterThanOrEqual(48)
      }
      expect(
        getByTestId("close-add-place").findByProps({ name: "close" }).props.size,
      ).toBe(24)
    })

    it("marks the title as the panel's heading", () => {
      const { getByText } = renderSheet()

      expect(getByText("Suggest business").props.accessibilityRole).toBe("header")
    })

    it("moves focus to the top of each step it changes to, and not on open", async () => {
      // The button that changed the step is not on the step it leads to, so
      // focus left where it was would be on nothing.
      // Which element took focus, by test id, read when the call is made: both
      // steps put their first label in the same slot, so React keeps one
      // element and changes its props rather than mounting another.
      const focusedIds: string[] = []
      const focus = jest
        .spyOn(AccessibilityInfo, "sendAccessibilityEvent")
        .mockImplementation((target, event) => {
          const { testID } = (target as unknown as { props: { testID: string } }).props
          focusedIds.push(`${testID}:${event}`)
        })
      const focused = () => focusedIds
      const { getByTestId } = renderSheet()
      expect(focus).not.toHaveBeenCalled()

      continueToCategories({ getByTestId })
      await waitFor(() => expect(focused()).toEqual(["place-category-start:focus"]))

      fireEvent.press(getByTestId("back-to-place-details"))
      await waitFor(() =>
        expect(focused()).toEqual([
          "place-category-start:focus",
          "place-details-start:focus",
        ]),
      )
      expect(focus).toHaveBeenCalledTimes(2)
    })

    it("makes every chip at least 44 tall, the smallest target a finger can be expected to hit", () => {
      const { getByTestId } = renderSheet()
      continueToCategories({ getByTestId })

      const style = StyleSheet.flatten(getByTestId("place-category-cafes").props.style)
      expect(style.minHeight).toBeGreaterThanOrEqual(44)
    })

    it("draws the review note in grey1, which holds its contrast on the light sheet", () => {
      const { getByTestId, getByText } = renderSheet()
      continueToCategories({ getByTestId })

      const note = getByText(/BTC Map/)
      expect(StyleSheet.flatten(note.props.style).color).toBe("#393939")
    })
  })
})

describe("AddPlacePanel optional details", () => {
  it("writes every field in Paragraph 3 Regular with a muted example, as the design does", async () => {
    const { getByTestId } = renderSheet()

    await waitFor(() => expect(getByTestId("place-name-input")).toBeTruthy())

    for (const testID of [
      "place-name-input",
      "place-website-input",
      "place-notes-input",
    ]) {
      const input = field(getByTestId, testID)
      expect(StyleSheet.flatten(input.props.style)).toMatchObject({
        fontFamily: "SourceSansPro-Regular",
        fontSize: 14,
        lineHeight: 18,
      })
      expect(input.props.placeholderTextColor).toBe("#8C8C97")
    }
    // The read-only location row too, which has no text box of its own.
    const coordinates = within(getByTestId("place-coordinates")).getByText(
      formatCoordinates(LOCATION),
    )
    expect(StyleSheet.flatten(coordinates.props.style)).toMatchObject({
      fontFamily: "SourceSansPro-Regular",
      fontSize: 14,
    })
  })

  it("asks for a website and notes under the name, with muted examples", async () => {
    const { getByTestId, getByText } = renderSheet()

    await waitFor(() => expect(getByTestId("place-name-input")).toBeTruthy())

    expect(getByText("Website (optional)")).toBeTruthy()
    expect(getByText("Extra notes (optional)")).toBeTruthy()
    // An optional field's example is muted, not disabled-grey: it is a
    // suggestion for a field that can be used.
    for (const [testID, placeholder] of [
      ["place-website-input", "example.com"],
      ["place-notes-input", "Accepts Lightning payments via Blink wallet"],
    ]) {
      const input = field(getByTestId, testID)
      expect(input.props.placeholder).toBe(placeholder)
      expect(input.props.placeholderTextColor).toBe("#8C8C97")
    }
  })

  it("does not need any of them to move on or to submit", async () => {
    const { getByTestId } = renderSheet()

    await waitFor(() => expect(getByTestId("place-name-input")).toBeTruthy())
    fillInForm({ getByTestId })

    expect(getByTestId("submit-place").props.accessibilityState).toMatchObject({
      disabled: false,
    })
  })

  it("sends what was filled in with the place", async () => {
    const { getByTestId } = renderSheet()

    await waitFor(() => expect(getByTestId("place-name-input")).toBeTruthy())
    fireEvent.changeText(field(getByTestId, "place-website-input"), "hopehouse.example")
    fireEvent.changeText(
      field(getByTestId, "place-notes-input"),
      "Upstairs\nAsk at the bar",
    )
    fillInForm({ getByTestId })
    fireEvent.press(getByTestId("submit-place"))

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({
        name: "Hope House",
        category: "cafes",
        latitude: LOCATION.latitude,
        longitude: LOCATION.longitude,
        website: "https://hopehouse.example",
        notes: "Upstairs\nAsk at the bar",
      }),
    )
  })

  it("caps each field where the backend does", async () => {
    const { getByTestId } = renderSheet()

    await waitFor(() => expect(getByTestId("place-name-input")).toBeTruthy())

    expect(field(getByTestId, "place-name-input").props.maxLength).toBe(100)
    expect(field(getByTestId, "place-website-input").props.maxLength).toBe(200)
    expect(field(getByTestId, "place-notes-input").props.maxLength).toBe(500)
  })

  it("outlines and explains a website that is not a web link, on Continue", async () => {
    const view = renderSheet()
    const { getByTestId, getByText, queryByText } = view

    await waitFor(() => expect(getByTestId("place-name-input")).toBeTruthy())
    fireEvent.changeText(field(getByTestId, "place-name-input"), "Hope House")
    fireEvent.changeText(field(getByTestId, "place-website-input"), "bitcoin:bc1qexample")

    // Nothing goes red while it is being typed.
    expect(queryByText("Enter a web address, like example.com")).toBeNull()
    expect(outline(getByTestId, "place-website-input")).toBe("transparent")

    // Continue is where it is caught, and the form stays on the details.
    fireEvent.press(getByTestId("continue-place"))
    expect(getByText("Enter a web address, like example.com")).toBeTruthy()
    // In the app's error box, unfilled: a bare red line under the field, with
    // no background, which is the standard for a field's own error.
    const [box] = view.UNSAFE_queryAllByType(GaloyErrorBox)
    expect(box.props.errorMessage).toBe("Enter a web address, like example.com")
    expect(box.props.filled).toBe(false)
    expect(outline(getByTestId, "place-website-input")).toBe("#FF5B5B")
    expect(view.queryByTestId("submit-place")).toBeNull()

    // Cleared, the field is simply optional again.
    fireEvent.changeText(field(getByTestId, "place-website-input"), "")
    expect(queryByText("Enter a web address, like example.com")).toBeNull()
    expect(outline(getByTestId, "place-website-input")).toBe("transparent")

    // And a bare host is a website, not a mistake.
    fireEvent.changeText(field(getByTestId, "place-website-input"), "hopehouse.example")
    expect(queryByText("Enter a web address, like example.com")).toBeNull()
    fireEvent.press(getByTestId("continue-place"))
    expect(getByTestId("submit-place")).toBeTruthy()
  })
  it("outlines a name too short for BTC Map on Continue, and moves on once it is long enough", async () => {
    // The backend refuses a name under three characters, and that refusal
    // would reach the user as "it may already be on the map".
    const { getByTestId, queryByTestId } = renderSheet()

    await waitFor(() => expect(getByTestId("place-name-input")).toBeTruthy())
    fireEvent.changeText(field(getByTestId, "place-name-input"), "Ab")

    expect(outline(getByTestId, "place-name-input")).toBe("transparent")
    expect(getByTestId("continue-place").props.accessibilityState).toMatchObject({
      disabled: false,
    })

    fireEvent.press(getByTestId("continue-place"))
    expect(outline(getByTestId, "place-name-input")).toBe("#FF5B5B")
    expect(queryByTestId("submit-place")).toBeNull()

    fireEvent.changeText(field(getByTestId, "place-name-input"), "Abc")
    expect(outline(getByTestId, "place-name-input")).toBe("transparent")
    fireEvent.press(getByTestId("continue-place"))
    expect(getByTestId("submit-place")).toBeTruthy()
  })
  it("leaves the name and website uncorrected by the keyboard", async () => {
    // A shop's name and a link are not words: autocorrect would rewrite them.
    const { getByTestId } = renderSheet()

    await waitFor(() => expect(getByTestId("place-name-input")).toBeTruthy())
    expect(field(getByTestId, "place-name-input").props.autoCorrect).toBe(false)
    expect(field(getByTestId, "place-website-input").props.autoCorrect).toBe(false)
  })
  it("sends once when two taps land in the same frame", async () => {
    // Both taps run before React renders the spinner, so a guard read from
    // state would let both through — and each would mint its own id, which
    // BTC Map would take as two different places.
    onSubmit.mockImplementation(() => new Promise<string | null>(() => {}))
    const { getByTestId } = renderSheet()

    await waitFor(() => expect(getByTestId("place-name-input")).toBeTruthy())
    fillInForm({ getByTestId })
    const onPress = pressHandler(getByTestId("submit-place"))
    act(() => {
      onPress()
      onPress()
    })

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
  })

  it("locks the details while a send is out", async () => {
    // What a send carries is fixed when it leaves: a correction typed in the
    // meantime could not reach the request, so the way back to the fields
    // stays shut until the answer is in.
    let resolveSend: (() => void) | undefined
    onSubmit.mockImplementation(
      () =>
        new Promise<string | null>((resolve) => {
          resolveSend = () => resolve("Could not send.")
        }),
    )
    const { getByTestId, queryByTestId } = renderSheet()

    await waitFor(() => expect(getByTestId("place-name-input")).toBeTruthy())
    fillInForm({ getByTestId })
    fireEvent.press(getByTestId("submit-place"))
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))

    expect(getByTestId("back-to-place-details").props.accessibilityState).toMatchObject({
      disabled: true,
    })
    fireEvent.press(getByTestId("back-to-place-details"))
    expect(queryByTestId("place-website-input")).toBeNull()

    resolveSend?.()
    await waitFor(() => expect(getByTestId("place-submission-error")).toBeTruthy())

    // Answered, the details are the user's to correct again.
    fireEvent.press(getByTestId("back-to-place-details"))
    expect(field(getByTestId, "place-website-input").props.editable).toBe(true)
    expect(field(getByTestId, "place-notes-input").props.editable).toBe(true)
  })

  it("takes the last failure off when a detail is edited", async () => {
    onSubmit.mockResolvedValue("Could not send.")
    const { getByTestId, queryByTestId } = renderSheet()

    await waitFor(() => expect(getByTestId("place-name-input")).toBeTruthy())
    fillInForm({ getByTestId })

    // Each round ends back on the categories, with the category still chosen.
    for (const testID of ["place-website-input", "place-notes-input"]) {
      fireEvent.press(getByTestId("submit-place"))
      await waitFor(() => expect(getByTestId("place-submission-error")).toBeTruthy())

      fireEvent.press(getByTestId("back-to-place-details"))
      fireEvent.changeText(field(getByTestId, testID), "example.com")
      fireEvent.press(getByTestId("continue-place"))
      expect(queryByTestId("place-submission-error")).toBeNull()
    }
  })
})
