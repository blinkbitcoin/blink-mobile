import { PlaceCategory, SubmittablePlaceCategory } from "./categories"
import { LatLng } from "./geo"
import { webUrl } from "./urls"

/**
 * A place someone is adding to BTC Map, as they are filling it in. Every field
 * is whatever is currently in the form, so nothing here is trusted to be
 * complete — see `buildPlaceSubmission`.
 */
export type PlaceSubmissionDraft = {
  name: string
  category: PlaceCategory | null
  location: LatLng | null
  website?: string
  notes?: string
}

/** A draft with everything a submission needs, ready to be sent. */
export type PlaceSubmission = {
  name: string
  category: SubmittablePlaceCategory
  latitude: number
  longitude: number
  /** Each optional detail is left out, not sent as "", when it was left blank. */
  website?: string
  notes?: string
}

// The backend's own bounds on a name. Long enough for a name with its branch in
// it, short enough that the field is not a way to write a paragraph onto
// someone else's map — and kept in step with the API, so the form never offers
// a name it would refuse with a sentence about the place being on the map.
export const PLACE_NAME_MIN_LENGTH = 3
export const PLACE_NAME_MAX_LENGTH = 100

// The backend refuses anything longer rather than cutting it, so the form stops
// at the same lengths instead of offering text the API will turn down.
export const PLACE_WEBSITE_MAX_LENGTH = 200
export const PLACE_NOTES_MAX_LENGTH = 500

// http(s), a host, and no whitespace anywhere: the same test the backend puts
// a website through, so the form never passes one the API would refuse.
const SUBMITTABLE_WEB_URL = /^https?:\/\/[^\s/?#]+\S*$/i

/**
 * The website as it would be sent, or undefined when what was typed is not a
 * web link. A bare host ("example.com") is upgraded to https by `webUrl`; any
 * other scheme is not a website, and a reviewer pastes this straight into the
 * place's OpenStreetMap tags.
 */
export const placeWebsite = (value: string): string | undefined => {
  const trimmed = value.trim()
  if (trimmed.length > PLACE_WEBSITE_MAX_LENGTH) return undefined
  const url = webUrl(trimmed)
  return url && SUBMITTABLE_WEB_URL.test(url) ? url : undefined
}

/** A blank website is fine — the field is optional. Only a wrong one is not. */
export const isPlaceWebsiteValid = (value: string): boolean =>
  !value.trim() || placeWebsite(value) !== undefined

const optionalText = (value: string | undefined, maxLength: number) =>
  value?.trim().slice(0, maxLength) || undefined

const isLatitude = (value: number) => Number.isFinite(value) && Math.abs(value) <= 90
const isLongitude = (value: number) => Number.isFinite(value) && Math.abs(value) <= 180

/**
 * The submission a draft amounts to, or null while it is still missing
 * something.
 *
 * A name and a category are both required. The name is the only thing that
 * identifies the place to whoever surveys it, and the category is what the map
 * draws — BTC Map classifies a place by the icon on its pin, so a place with no
 * category has no pin (see `categories.ts`). `other` does not count: it is a
 * filter bucket for icons we do not recognise, not a description of a place, so
 * submitting it would tell BTC Map nothing.
 *
 * The coordinates come from a pin dropped on the map rather than typed, so they
 * are checked for range rather than parsed: what this rules out is a submission
 * built before anything was placed.
 */
export const buildPlaceSubmission = (
  draft: PlaceSubmissionDraft,
): PlaceSubmission | null => {
  const name = draft.name.trim().slice(0, PLACE_NAME_MAX_LENGTH)

  if (
    name.length < PLACE_NAME_MIN_LENGTH ||
    !draft.category ||
    draft.category === "other" ||
    !draft.location
  ) {
    return null
  }

  const { latitude, longitude } = draft.location
  if (!isLatitude(latitude) || !isLongitude(longitude)) return null

  // Optional, but not ignorable: a website that is not one is something the
  // user means to send, so it holds the submission back until it is fixed or
  // cleared rather than being dropped on the way out.
  const website = draft.website?.trim() ? placeWebsite(draft.website) : undefined
  if (draft.website?.trim() && !website) return null

  const notes = optionalText(draft.notes, PLACE_NOTES_MAX_LENGTH)

  return {
    name,
    category: draft.category,
    latitude,
    longitude,
    ...(website ? { website } : {}),
    ...(notes ? { notes } : {}),
  }
}

// Six decimal places is ~11 cm at the equator, which is finer than any phone's
// fix and finer than a pin can be placed by hand. It is also how OpenStreetMap
// itself rounds, so a coordinate read off this screen matches the one that ends
// up on the map.
const COORDINATE_DECIMALS = 6

/** The dropped pin's position, for showing back to whoever dropped it. */
export const formatCoordinates = ({ latitude, longitude }: LatLng): string =>
  `${latitude.toFixed(COORDINATE_DECIMALS)}, ${longitude.toFixed(COORDINATE_DECIMALS)}`
