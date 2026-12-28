// One story plan as a Jest test: where its file goes and what it says. Every plan gets a test.
// Some are marked:
//   - one that needs a physical phone (a camera, an NFC reader, a finger) runs with what the
//     app's list puts before that phone (AppLists.hardware: the code its camera sees, the card
//     at its reader), given to it once the story's account is set up. One the list does not
//     have is written as a skipped test that says why, as its Maestro flow is skipped without
//     a phone;
//   - one story-contract holds as blocked (it needs a backend or credentials the setup the
//     stories run on does not have, by the configuration's `available`) is written as a
//     skipped test that says what it needs: `story-contract run` leaves its flow out too;
//   - one that needs a release build of the app, which this adapter has and that setup does
//     not (AppLists.release), is not blocked here: it runs with a release build installed;
//   - one that claims something only one story can hold at a time on the backend
//     (AppLists.claims) is named `.serial.story.spec.tsx`, to be run one at a time, apart
//     from the rest;
//   - one whose steps say which phone it is on ("I am on an iPhone": `platform:ios`), or that
//     is listed as about what only Android has (AppLists.iphone.androidOnly), runs on that
//     phone alone.
// Every other test runs as both phones. The plans are compiled for Android, so where an iPhone
// words or does a thing its own way the test says both (AppLists.iphone).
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
   * What the stories that need a physical phone hold in their hands (app/hardware.json), in
   * the words the app's part of the adapter knows (app/hardware.ts), by story.
   */
  hardware: {
    stories: Readonly<Record<string, Readonly<Record<string, string>>>>;
  };
  /** What an iPhone words or does its own way (app/iphone.json). */
  iphone: {
    /**
     * What the app calls a thing on either phone ("Google Drive", "Apple iCloud").
     */
    words: readonly { android: string; iphone: string }[];
    /**
     * The stories with a text an iPhone gives a test another way than Android does, since the
     * app labels the element it is in: why, and that label for each such text.
     */
    labels: Readonly<Record<string, { why: string; words: Readonly<Record<string, string>> }>>;
    /** The stories whose step back is the swipe from the edge of an iPhone, and why. */
    swipesBack: Why;
    /** The stories whose step back is a button on an iPhone: why, and what it says. */
    tapsBack: Readonly<Record<string, { why: string; button: string }>>;
    /** The stories about what only Android has, and why. */
    androidOnly: Why;
  };
};

/** Why each story is listed, by its id. */
type Why = Readonly<Record<string, string>>;

export type StoryFile = {
  /** Where it goes in the stories folder. */
  path: string;
  text: string;
  /** Whether it runs, or is written as skipped, and for which of the two reasons. */
  kind: 'runs' | 'needsPhone' | 'blocked';
  serial: boolean;
  /** The one phone it runs on, or null for both. */
  only: 'android' | 'iphone' | null;
  release: boolean;
};

/** Why a plan cannot run without a physical phone, or null. */
const needsPhone = (plan: Plan): string | null => {
  const needs = plan.requirements.filter((need) => need.kind.startsWith('physical-device:'));
  return needs.length > 0 ? needs.map((need) => `${need.kind} (${need.reason})`).join('; ') : null;
};

/** The actions with what the story holds in its hands put there, once its account is set up. */
const holding = (
  actions: readonly Action[],
  hardware: Readonly<Record<string, string>>,
): Action[] => {
  const settingUp = actions.findIndex(({ kind }) => kind !== 'launch' && kind !== 'runFixture');
  const at = settingUp === -1 ? actions.length : settingUp;
  return [
    ...actions.slice(0, at),
    { kind: 'runFixture', name: 'hardware', params: hardware },
    ...actions.slice(at),
  ];
};

type OnlyOn = { phone: 'android' | 'iphone'; why: string };

/** The one phone a story is about, by its own steps or by the app's list, and why; or null. */
const onlyOn = (plan: Plan, { iphone }: AppLists): OnlyOn | null => {
  const said = plan.requirements.find(({ kind }) => kind.startsWith('platform:'));
  if (said) return { phone: said.kind === 'platform:ios' ? 'iphone' : 'android', why: said.reason };
  const why = iphone.androidOnly[plan.storyId];
  return why === undefined ? null : { phone: 'android', why };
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

const PLAIN: readonly string[] = ['text', 'dynamicText', 'a11yLabel'];

/** How the steps of one story are written: what an iPhone has its own way, and the indent. */
type Style = {
  words: AppLists['iphone']['words'];
  swipes: string | undefined;
  /** The button that is the story's way back on an iPhone, and why. */
  taps: { why: string; button: string } | undefined;
  indent: string;
};

/** What an iPhone has in place of the element's text, when it is another. */
const wordsFor = (selector: Selector, words: Style['words']) =>
  PLAIN.includes(selector.kind)
    ? words.find(({ android }) => android === selector.value)
    : undefined;

const target = (selector: Selector | null, words: Style['words']): string => {
  if (selector === null) return 'null';
  // An element's id (React Native's testID), for what no text or label tells apart.
  if (selector.kind === 'testId') return `{ id: ${JSON.stringify(selector.value)} }`;
  const there = wordsFor(selector, words);
  if (PLAIN.includes(selector.kind))
    return `{ text: ${JSON.stringify(selector.value)}${there ? `, iphone: ${JSON.stringify(there.iphone)}` : ''} }`;
  const pattern = selectorPattern(selector);
  if (pattern === null)
    throw new Error(`an element cannot be found by its ${selector.kind} ("${selector.value}")`);
  return `{ pattern: ${JSON.stringify(pattern)} }`;
};

const steps = (actions: readonly Action[], style: Style): string =>
  actions.map((action, at) => `${style.indent}${line(action, actions[at - 1], style)}`).join('\n');

const line = (action: Action, before: Action | undefined, style: Style): string => {
  const { words, swipes, taps, indent } = style;
  const at = (selector: Selector | null): string => target(selector, words);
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
      return `await app.${action.kind}(${at(action.target)});`;
    case 'expectVisible':
      // Right after a start the app may still be loading, as the Maestro output allows for.
      return `await app.expectVisible(${at(action.target)}${before?.kind === 'launch' ? ', START_MS' : ''});`;
    case 'expectBelow':
      return `await app.expectBelow(${at(action.target)}, ${at(action.anchor)});`;
    case 'expectEnabled':
      return `await app.expectEnabled(${at(action.target)}, ${action.enabled});`;
    case 'expectSwitch':
      return `await app.expectSwitch(${at(action.target)}, ${action.on});`;
    case 'type':
      return `await app.type(${JSON.stringify(action.text)}, ${at(action.target)});`;
    case 'scroll':
      return `await app.scroll(${at(action.until)}${action.direction ? `, ${JSON.stringify(action.direction)}` : ''});`;
    case 'swipe':
      return `await app.swipe(${at(action.from)}, ${JSON.stringify(action.direction)});`;
    case 'wait':
      return `await app.wait(${action.ms});`;
    case 'openLink':
      return `await app.openLink(${JSON.stringify(action.url)});`;
    case 'setNetwork':
      return `await app.setNetwork(${JSON.stringify({ online: action.online })});`;
    case 'back':
      if (taps)
        return `// On an iPhone: ${taps.why}.\n${indent}await app.back({ iphone: { tap: ${JSON.stringify(taps.button)} } });`;
      return swipes === undefined
        ? 'await app.back();'
        : `// On an iPhone: ${swipes}.\n${indent}await app.back({ iphone: "swipe" });`;
    case 'background':
    case 'hideKeyboard':
      return `await app.${action.kind}();`;
    case 'setSwitch':
      return `await app.setSwitch(${at(action.target)}, ${action.on}, async () => {\n${steps(action.after ?? [], { ...style, indent: `${indent}  ` })}\n${indent}});`;
    default:
      throw new Error(`the action "${(action satisfies never as Action).kind}" has no Jest output`);
  }
};

/** The plan's steps; one that cannot be written fails naming the story it is in. */
const stepsOf = ({ storyId, scenario, actions }: Plan, iphone: AppLists['iphone']): string => {
  const labels = iphone.labels[storyId];
  const own = Object.entries(labels?.words ?? {}).map(([android, there]) => ({
    android,
    iphone: there,
  }));
  try {
    const written = steps(actions, {
      words: [...own, ...iphone.words],
      swipes: iphone.swipesBack[storyId],
      taps: iphone.tapsBack[storyId],
      indent: '  ',
    });
    for (const { android, iphone: there } of own)
      if (
        !written.includes(`{ text: ${JSON.stringify(android)}, iphone: ${JSON.stringify(there)} }`)
      )
        throw new Error(`"${android}" is not a text of this story`);
    return labels === undefined ? written : `  // On an iPhone: ${labels.why}.\n${written}`;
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

const running = (
  plan: Plan,
  release: boolean,
  { iphone }: AppLists,
  only: OnlyOn | null,
): string => `${header(plan)}
import { START_MS, story } from '../../../app/story';

void START_MS;
story${release ? '.onReleaseBuild' : ''}${only === null ? `(${title(plan)}` : `.on${only.phone === 'iphone' ? 'Iphone' : 'Android'}(${title(plan)}, ${JSON.stringify(only.why)}`}, async (app) => {
${stepsOf(plan, iphone)}
});
`;

/** The test a plan becomes. */
export const storyFile = (plan: Plan, lists: AppLists): StoryFile => {
  const path = (serial: boolean): string =>
    `${plan.namespace ?? 'any'}/${plan.area}/${plan.storyId}--${plan.slug}${serial ? '.serial' : ''}.story.spec.tsx`;
  const left = { path: path(false), serial: false, only: null, release: false };
  const phone = needsPhone(plan);
  const hardware = lists.hardware.stories[plan.storyId];
  if (phone === null && hardware !== undefined)
    throw new Error(`app/hardware.json: ${plan.storyId} needs nothing of a physical phone`);
  if (phone !== null && hardware === undefined)
    return { ...left, kind: 'needsPhone', text: skipped(plan, 'needsPhone', phone) };
  if (plan.status.kind === 'blocked' && hardware === undefined)
    return { ...left, kind: 'blocked', text: skipped(plan, 'blocked', plan.status.reason) };
  const serial = exclusive(plan, lists.claims);
  const release = plan.requirements.some((need) => lists.release.includes(need.kind));
  const only = onlyOn(plan, lists);
  return {
    kind: 'runs',
    path: path(serial),
    text: running(
      hardware === undefined ? plan : { ...plan, actions: holding(plan.actions, hardware) },
      release,
      lists,
      only,
    ),
    serial,
    only: only?.phone ?? null,
    release,
  };
};
