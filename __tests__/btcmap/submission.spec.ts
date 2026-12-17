import {
  PLACE_NAME_MAX_LENGTH,
  PLACE_NOTES_MAX_LENGTH,
  PLACE_WEBSITE_MAX_LENGTH,
  PlaceSubmissionDraft,
  buildPlaceSubmission,
  formatCoordinates,
  isPlaceWebsiteValid,
  placeWebsite,
} from "@app/btcmap/submission"

const LOCATION = { latitude: 13.496743, longitude: -89.439462 }

const draft = (overrides: Partial<PlaceSubmissionDraft> = {}): PlaceSubmissionDraft => ({
  name: "Hope House",
  category: "cafes",
  location: LOCATION,
  ...overrides,
})

describe("buildPlaceSubmission", () => {
  it("carries every filled-in field through", () => {
    expect(buildPlaceSubmission(draft())).toEqual({
      name: "Hope House",
      category: "cafes",
      latitude: LOCATION.latitude,
      longitude: LOCATION.longitude,
    })
  })

  it("refuses a place with nothing to call it", () => {
    // Whitespace is not a name: the survey it turns into has to identify
    // something to whoever walks there.
    expect(buildPlaceSubmission(draft({ name: "" }))).toBeNull()
    expect(buildPlaceSubmission(draft({ name: "   " }))).toBeNull()
  })

  it("refuses a place with no category", () => {
    // BTC Map draws a place as the icon its category resolves to, so one
    // without a category is a place with no pin.
    expect(buildPlaceSubmission(draft({ category: null }))).toBeNull()
  })

  it("refuses a place whose category is the catch-all", () => {
    // "other" is a filter bucket for icons we do not recognise, not a
    // description of a place — submitting it would tell BTC Map nothing.
    expect(buildPlaceSubmission(draft({ category: "other" }))).toBeNull()
  })

  it("refuses a place that was never put anywhere", () => {
    expect(buildPlaceSubmission(draft({ location: null }))).toBeNull()
  })

  it("refuses coordinates that are not on the globe", () => {
    expect(
      buildPlaceSubmission(draft({ location: { latitude: 91, longitude: 0 } })),
    ).toBeNull()
    expect(
      buildPlaceSubmission(draft({ location: { latitude: 0, longitude: -181 } })),
    ).toBeNull()
    expect(
      buildPlaceSubmission(draft({ location: { latitude: NaN, longitude: 0 } })),
    ).toBeNull()
  })

  it("keeps a place sitting exactly on a pole or the date line", () => {
    // The bounds are inclusive; somewhere on them is a real place, not a typo.
    expect(
      buildPlaceSubmission(draft({ location: { latitude: -90, longitude: 180 } })),
    ).toMatchObject({ latitude: -90, longitude: 180 })
  })

  it("trims what was typed rather than sending the spaces around it", () => {
    expect(buildPlaceSubmission(draft({ name: "  Hope House  " }))).toMatchObject({
      name: "Hope House",
    })
  })

  it("refuses a name shorter than BTC Map takes", () => {
    // The backend turns down anything under three characters, and that
    // refusal would read as "it may already be on the map".
    expect(buildPlaceSubmission(draft({ name: "Ab" }))).toBeNull()
    expect(buildPlaceSubmission(draft({ name: " Abc " }))).toMatchObject({ name: "Abc" })
  })

  it("caps the name at the backend's 100", () => {
    expect(PLACE_NAME_MAX_LENGTH).toBe(100)
  })

  it("caps the name", () => {
    const submission = buildPlaceSubmission(draft({ name: "a".repeat(500) }))

    expect(submission?.name).toHaveLength(PLACE_NAME_MAX_LENGTH)
  })
})

describe("buildPlaceSubmission optional details", () => {
  it("carries the details through, trimmed, with the website as a link", () => {
    expect(
      buildPlaceSubmission(
        draft({
          website: " hopehouse.example ",
          notes: " Upstairs\nAsk at the bar ",
        }),
      ),
    ).toEqual({
      name: "Hope House",
      category: "cafes",
      latitude: LOCATION.latitude,
      longitude: LOCATION.longitude,
      website: "https://hopehouse.example",
      notes: "Upstairs\nAsk at the bar",
    })
  })

  it("leaves blank details out rather than sending empty strings", () => {
    const submission = buildPlaceSubmission(draft({ website: "", notes: "\n" }))

    expect(submission).not.toBeNull()
    expect(submission).not.toHaveProperty("website")
    expect(submission).not.toHaveProperty("notes")
  })

  it("caps the notes", () => {
    const submission = buildPlaceSubmission(draft({ notes: "n".repeat(900) }))

    expect(submission?.notes).toHaveLength(PLACE_NOTES_MAX_LENGTH)
  })

  it("does not become a submission while the website is not a web link", () => {
    for (const website of [
      "javascript:alert(1)", // eslint-disable-line no-script-url -- the point of the test
      "bitcoin:bc1qexample",
      "example .com",
    ]) {
      expect(buildPlaceSubmission(draft({ website }))).toBeNull()
    }
  })

  it("keeps the name and category rules as they were", () => {
    expect(buildPlaceSubmission(draft({ name: " ", notes: "Upstairs" }))).toBeNull()
    expect(
      buildPlaceSubmission(draft({ category: null, website: "example.com" })),
    ).toBeNull()
  })
})

describe("placeWebsite", () => {
  it("upgrades a bare host and keeps a web link", () => {
    expect(placeWebsite("example.com")).toEqual("https://example.com")
    expect(placeWebsite("http://example.com/menu")).toEqual("http://example.com/menu")
  })

  it("refuses what the backend refuses", () => {
    // The same rules as the API, so the form never sends a website it would
    // turn down — that refusal would read as "already on the map".
    for (const website of [
      "javascript:alert(1)", // eslint-disable-line no-script-url -- the point of the test
      "mailto:owner@example.com",
      "ftp://example.com",
      "http:example.com",
      "https://",
      "//example.com",
      "example .com",
      `${"w".repeat(PLACE_WEBSITE_MAX_LENGTH)}.com`,
    ]) {
      expect(placeWebsite(website)).toBeUndefined()
    }
  })

  it("treats a blank website as valid, since the field is optional", () => {
    expect(isPlaceWebsiteValid("")).toBe(true)
    expect(isPlaceWebsiteValid("  ")).toBe(true)
    expect(isPlaceWebsiteValid("bitcoin:bc1q")).toBe(false)
  })
})

describe("formatCoordinates", () => {
  it("prints both halves to the precision OpenStreetMap itself stores", () => {
    expect(formatCoordinates(LOCATION)).toBe("13.496743, -89.439462")
  })

  it("pads a round number out rather than shortening it", () => {
    // Two coordinates of different lengths would jitter the row they sit in as
    // the map is panned.
    expect(formatCoordinates({ latitude: 0, longitude: -1.5 })).toBe(
      "0.000000, -1.500000",
    )
  })
})
