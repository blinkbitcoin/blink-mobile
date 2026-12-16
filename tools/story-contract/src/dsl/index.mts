/**
 * The step DSL: what a consumer's step library imports. See docs/steps.md.
 *
 *   import { step, tap, text } from '…/story-contract/src/dsl/index.mts';
 *   export default [step('I tap {string}', (label) => [tap(text(label))])];
 */

export type {
  AppMapData,
  AppNavigator,
  AppScreen,
  ScreenReach,
} from '../domain/app-map.mts';
export type { Action, FixtureParams, Selector } from '../domain/ir.mts';
export type { RequirementKind } from '../domain/requirements.mts';
export type {
  FixtureRequest,
  Keyword,
  StepContext,
  StepDefinition,
} from '../domain/step-definition.mts';
export type { StepArgument } from '../domain/story.mts';
export {
  a11y,
  back,
  backend,
  background,
  credentials,
  designId,
  device,
  dynamicText,
  dynamicTextMatches,
  expectBelow,
  expectDisabled,
  expectEnabled,
  expectNotVisible,
  expectSwitch,
  expectVisible,
  hideKeyboard,
  launch,
  openLink,
  platform,
  runFixture,
  scroll,
  setDevSwitch,
  setNetwork,
  setSwitch,
  swipe,
  tap,
  text,
  textMatches,
  textStartsWith,
  type,
  wait,
} from './actions.mts';
export {
  type Builder,
  fixture,
  Given,
  type StepOptions,
  step,
  Then,
  When,
} from './steps.mts';
