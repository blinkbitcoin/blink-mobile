// One story plan as a Jest test: where its file goes and what it says. Every plan gets a test.
// Some are marked:
//   - one that needs a physical phone (a camera, an NFC reader, a finger) is written as a
//     skipped test that says why, as its Maestro flow is skipped without a phone;
//   - one story-contract holds as blocked (it needs a backend or credentials the setup the
//     stories run on does not have, by the configuration's `available`) is written as a
//     skipped test that says what it needs: `story-contract run` leaves its flow out too;
//   - one that needs a release build of the app, which this adapter has and that setup does
//     not (AppLists.release), is not blocked here: it runs with a release build installed;
//   - one that claims something only one story can hold at a time on the backend
//     (AppLists.claims) is named `.serial.story.spec.tsx`, to be run one at a time, apart
//     from the rest;
//   - one that cannot pass as an iPhone (AppLists.androidOnly) runs on Android alone.
import { selectorPattern } from '../../../node_modules/@blinkbitcoin/story-contract/dist/domain/ir.mjs';
import type { Plan } from './plans.mts';

type Action = Plan['actions'][number];
type Selector = Extract<Action, { kind: 'tap' }>['target'];

/** What the app's part of the adapter says about its stories (app/*.json). */
export type AppLists = {
  /**
   * The fixture parameters that claim what only one story at a time can hold
   * (app/exclusive.json), `unless` another parameter has the value given.
   */
  claims: readonly { fixture: string; param: string; unless?: Record<string, string> }[];
  /**
   * The requirements a release build of the app answers (app/builds.json). The emulator setup
   * has no such build, so `contract.available` does not list them and the Maestro flow stays
   * blocked; here a release build is the same JavaScript started with the developer flag off.
   */
  release: readonly string[];
  /**
   * The plans are compiled for Android. What keeps one from passing as an iPhone, and why: a
   * text only the Android app has, which it looks for or types, or the story by name
   * (app/android-only.json).
   */
  androidOnly: {
    texts: readonly { text: string; why: string }[];
    stories: Readonly<Record<string, string>>;
  };
};

export type StoryFile = {
  /** Where it goes in the stories folder. */
  path: string;
  text: string;
  /** Whether it runs, or is written as skipped, and for which of the two reasons. */
  kind: 'runs' | 'needsPhone' | 'blocked';
  serial: boolean;
  android: boolean;
  release: boolean;
};

/** Why a plan cannot run without a physical phone, or null. */
const needsPhone = (plan: Plan): string | null => {
  const needs = plan.requirements.filter((need) => need.kind.startsWith('physical-device:'));
  return needs.length > 0 ? needs.map((need) => `${need.kind} (${need.reason})`).join('; ') : null;
};

/** Whether a plan claims what only one story at a time can hold. */
const exclusive = (plan: Plan, claims: AppLists['claims']): boolean =>
  plan.actions.some(
    (action) =>
      action.kind === 'runFixture' &&
      claims.some(
        (claim) =>
          claim.fixture === action.name &&
          action.params[claim.param] !== undefined &&
          !Object.entries(claim.unless ?? {}).some(([key, value]) => action.params[key] === value),
      ),
  );

/** Why a plan cannot pass as an iPhone, or null. */
const onlyAndroid = (plan: Plan, { texts, stories }: AppLists['androidOnly']): string | null => {
  const listed = stories[plan.storyId];
  if (listed) return listed;
  const said = JSON.stringify(plan.actions);
  const named = texts.find(({ text }) => said.includes(JSON.stringify(text)));
  return named ? `it names "${named.text}": ${named.why}` : null;
};

const PLAIN: readonly string[] = ['text', 'dynamicText', 'a11yLabel'];

const target = (selector: Selector | null): string => {
  if (selector === null) return 'null';
  // An element's id (React Native's testID), for what no text or label tells apart.
  if (selector.kind === 'testId') return `{ id: ${JSON.stringify(selector.value)} }`;
  if (PLAIN.includes(selector.kind)) return `{ text: ${JSON.stringify(selector.value)} }`;
  const pattern = selectorPattern(selector);
  if (pattern === null)
    throw new Error(`an element cannot be found by its ${selector.kind} ("${selector.value}")`);
  return `{ pattern: ${JSON.stringify(pattern)} }`;
};

const steps = (actions: readonly Action[], indent: string): string =>
  actions.map((action, at) => `${indent}${line(action, actions[at - 1], indent)}`).join('\n');

const line = (action: Action, before: Action | undefined, indent: string): string => {
  switch (action.kind) {
    case 'launch': {
      const { kind, ...how } = action;
      return `await app.${kind}(${JSON.stringify(how)});`;
    }
    case 'runFixture':
      return `await app.runFixture(${JSON.stringify(action.name)}, ${JSON.stringify(action.params)});`;
    case 'setDevSwitch':
      return `await app.setDevSwitch(${JSON.stringify(action.name)}, ${action.on});`;
    case 'tap':
    case 'expectNotVisible':
      return `await app.${action.kind}(${target(action.target)});`;
    case 'expectVisible':
      // Right after a start the app may still be loading, as the Maestro output allows for.
      return `await app.expectVisible(${target(action.target)}${before?.kind === 'launch' ? ', START_MS' : ''});`;
    case 'expectBelow':
      return `await app.expectBelow(${target(action.target)}, ${target(action.anchor)});`;
    case 'expectEnabled':
      return `await app.expectEnabled(${target(action.target)}, ${action.enabled});`;
    case 'expectSwitch':
      return `await app.expectSwitch(${target(action.target)}, ${action.on});`;
    case 'type':
      return `await app.type(${JSON.stringify(action.text)}, ${target(action.target)});`;
    case 'scroll':
      return `await app.scroll(${target(action.until)}${action.direction ? `, ${JSON.stringify(action.direction)}` : ''});`;
    case 'swipe':
      return `await app.swipe(${target(action.from)}, ${JSON.stringify(action.direction)});`;
    case 'wait':
      return `await app.wait(${action.ms});`;
    case 'openLink':
      return `await app.openLink(${JSON.stringify(action.url)});`;
    case 'setNetwork':
      return `await app.setNetwork(${JSON.stringify({ online: action.online })});`;
    case 'back':
    case 'background':
    case 'hideKeyboard':
      return `await app.${action.kind}();`;
    case 'setSwitch':
      return `await app.setSwitch(${target(action.target)}, ${action.on}, async () => {\n${steps(action.after ?? [], `${indent}  `)}\n${indent}});`;
    default:
      throw new Error(`the action "${(action satisfies never as Action).kind}" has no Jest output`);
  }
};

/** The plan's steps; one that cannot be written fails naming the story it is in. */
const stepsOf = ({ storyId, scenario, actions }: Plan): string => {
  try {
    return steps(actions, '  ');
  } catch (error) {
    throw new Error(`${storyId}, scenario "${scenario}": ${(error as Error).message}`);
  }
};

const title = (plan: Plan): string => JSON.stringify(`${plan.storyId}: ${plan.scenario}`);

const header = (plan: Plan): string =>
  `// Generated by user-stories/jest-data/compile/emit.mts from ${plan.storyId}, scenario "${plan.scenario}".
// Do not edit: change the story or the step library, then generate again.`;

const skipped = (
  plan: Plan,
  kind: 'needsPhone' | 'blocked',
  why: string,
): string => `${header(plan)}
import { story } from '../../../app/story';

story.${kind}(${title(plan)}, ${JSON.stringify(why)});
`;

const running = (plan: Plan, release: boolean, android: string | null): string => `${header(plan)}
import { START_MS, story } from '../../../app/story';

void START_MS;
story${release ? '.onReleaseBuild' : ''}${android === null ? `(${title(plan)}` : `.onAndroid(${title(plan)}, ${JSON.stringify(android)}`}, async (app) => {
${stepsOf(plan)}
});
`;

/** The test a plan becomes. */
export const storyFile = (plan: Plan, lists: AppLists): StoryFile => {
  const path = (serial: boolean): string =>
    `${plan.namespace ?? 'any'}/${plan.area}/${plan.storyId}--${plan.slug}${serial ? '.serial' : ''}.story.spec.tsx`;
  const left = { path: path(false), serial: false, android: false, release: false };
  const phone = needsPhone(plan);
  if (phone !== null)
    return { ...left, kind: 'needsPhone', text: skipped(plan, 'needsPhone', phone) };
  if (plan.status.kind === 'blocked')
    return { ...left, kind: 'blocked', text: skipped(plan, 'blocked', plan.status.reason) };
  const serial = exclusive(plan, lists.claims);
  const release = plan.requirements.some((need) => lists.release.includes(need.kind));
  const android = onlyAndroid(plan, lists.androidOnly);
  return {
    kind: 'runs',
    path: path(serial),
    text: running(plan, release, android),
    serial,
    android: android !== null,
    release,
  };
};
