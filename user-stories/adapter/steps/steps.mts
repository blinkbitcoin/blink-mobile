// Blink's step library entry point: aggregates the internal step slices so
// @blinkbitcoin/story-contract discovers every matcher from adapter/steps/*.mts.
import assertions from './internal/assertions.mts';
import deviceSteps from './internal/device.mts';
import gestures from './internal/gestures.mts';
import interaction from './internal/interaction.mts';
import money from './internal/money.mts';
import navigation from './internal/navigation.mts';
import state from './internal/state.mts';

export default [
  ...assertions,
  ...deviceSteps,
  ...gestures,
  ...interaction,
  ...money,
  ...navigation,
  ...state,
];
