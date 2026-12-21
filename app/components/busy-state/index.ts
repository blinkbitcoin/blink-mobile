// The public surface. The chip, connector and body column are internal: a flow
// that needs this look uses `BusyStateScreen` (or `BusyStateAnimation` for the
// pictogram alone) rather than reassembling the parts.
/** @public The pictogram alone, for a flow that needs only it; no adopter yet. */
export { BusyStateAnimation, type BusyStateAnimationProps } from './busy-state-animation';
export type { BusyStateError } from './busy-state-error';
/** @public The props a caller builds the screen from; no adopter yet. */
export type { BusyStateScreenProps } from './busy-state-screen';
export { type BusyCompletion, BusyStateScreen } from './busy-state-screen';
/** @public The sizes and timings a caller reads; CHIP_GLYPH_SIZE has no adopter yet. */
export { CHIP_GLYPH_SIZE, MIN_VISIBLE_MS, SIGNAL_MS } from './config';
