import { stringify } from 'yaml';
import type { Phase } from '../domain/coverage.mts';
import { flowStem } from '../domain/flows.mts';
import type { Action, ActionKind, ExecutionPlan, Selector } from '../domain/ir.mts';
import { categoryOf } from '../domain/requirements.mts';
import { escapeRegex, toBytes } from '../domain/text.mts';
import type { OutputFile } from '../domain/tree.mts';
import type { Emitter } from '../ports/emitter.mts';
import type { SelectorStrategy, Target } from '../ports/selector-strategy.mts';
import {
  caseCheck,
  type ExactText,
  type MaestroCommand,
  SETTLE,
  scrollCommands,
  tapCommands,
} from './maestro-case-commands.mts';

/*
 * Plans as Maestro flows: one YAML file per scenario under `<area>/` (`<namespace>/<area>/`
 * for a consumer with namespaces), and a config.yaml that runs them all. Each action maps to Maestro commands through one table; the app id comes
 * from the environment (`-e APP_ID=…`), as the app's own flows take it.
 */

export type MaestroOptions = {
  readonly selectors: SelectorStrategy;
  /** The fixture script flows run, relative to the flows directory (POSIX separators). */
  readonly fixtureScript: string;
  /**
   * The flow a fixture's script is followed by, by fixture name, relative to the flows
   * directory: what brings the app into the state the script made (logging in to the account
   * it created). A fixture without one is the script alone.
   */
  readonly fixtureFlows: Readonly<Record<string, string>>;
  /**
   * For a consumer with namespaces, the tag a flow names its namespace in (`account` →
   * `account:custodial`); null for one without, whose flows sit directly under their area.
   */
  readonly namespaces: { readonly tag: string } | null;
  /**
   * The script a flow runs to tell the fixture service which story it is (`STORY`) and
   * which part of it is running (`PHASE`): `setup` right after it launches the app, `steps`
   * once the fixtures and switches that follow the launch are done, and `end` after the
   * last step, so the coverage of the setup's shortcuts does not count for the story and
   * its last steps' does. Relative to the flows directory;
   * null: none. It does nothing unless the run collects coverage.
   */
  readonly storyScript: string | null;
};

type Command = MaestroCommand;

type Context = {
  /** The tags a flow's namespace gives it. */
  readonly namespaceTags: (plan: ExecutionPlan) => readonly string[];
  readonly select: (selector: Selector) => Readonly<Record<string, string>>;
  /**
   * The selector's text in the story's case alone (`(?-i)`, Java's flag for case-sensitive),
   * with the text as written; null for a selector that is not a plain text or label.
   */
  readonly exact: (selector: Selector) => ExactText | null;
  /**
   * The fixture script, told which fixture to run and its parameters as JSON, then the
   * fixture's own flow if it has one.
   */
  readonly script: (
    fixture: string,
    params: Readonly<Record<string, unknown>>,
  ) => readonly Command[];
  /** The story marker for a part of the flow, if any. */
  readonly story: (plan: ExecutionPlan, phase: Phase) => readonly Command[];
  /** Whether the action comes right after a launch, when the app may still be starting. */
  readonly afterLaunch: boolean;
};

type Commands = {
  readonly [Kind in ActionKind]: (
    action: Extract<Action, { kind: Kind }>,
    context: Context,
  ) => readonly Command[];
};

/**
 * How long a flow waits for something to show: a screen that loads (an invoice made, a map
 * drawn) can take longer than `assertVisible`'s few seconds. It returns as soon as it shows,
 * so only a flow that fails waits this long.
 */
export const SHOW_MS = 15000;

/**
 * How long a check right after a launch waits: a cold start (a debug build loading its bundle,
 * an instrumented one most of all) can take minutes. It too returns as soon as it shows.
 */
export const START_MS = 180000;

/**
 * A switch as Maestro finds it: its label, in the state given, to the right of the label's own
 * text. The row's title reads the same words and is never checked, so without `rightOf` a
 * check that the switch is off would pass on the title alone.
 */
const switchIn = (selector: Readonly<Record<string, string>>, on: boolean | null) => ({
  ...selector,
  ...(on === null ? {} : { checked: on }),
  rightOf: selector,
});

/** Back online: what a flow that takes the device off the network runs when it ends. */
const ONLINE: Command = { setAirplaneMode: 'disabled' };

const COMMANDS: Commands = {
  launch: ({ clearState, stopApp }) => [
    { launchApp: { clearState, ...(stopApp === undefined ? {} : { stopApp }) } },
  ],
  tap: ({ target }, context) => tapCommands(target, context),
  type: ({ text, target }, context) => [
    ...(target === null ? [] : tapCommands(target, context)),
    text === '' ? { eraseText: 50 } : { inputText: text },
  ],
  expectVisible: ({ target }, context) => [
    {
      extendedWaitUntil: {
        visible: context.select(target),
        timeout: context.afterLaunch ? START_MS : SHOW_MS,
      },
    },
    ...caseCheck(target, context),
  ],
  expectNotVisible: ({ target }, { select }) => [SETTLE, { assertNotVisible: select(target) }],
  expectBelow: ({ target, anchor }, { select }) => [
    {
      extendedWaitUntil: {
        visible: { ...select(target), below: select(anchor) },
        timeout: SHOW_MS,
      },
    },
  ],
  expectEnabled: ({ target, enabled }, { select }) => [
    { assertVisible: { ...select(target), enabled } },
  ],
  scroll: ({ until, direction }, context) =>
    until === null ? ['scroll'] : scrollCommands(until, context, direction),
  swipe: ({ from, direction }, { select }) => [
    {
      swipe: {
        ...(from === null ? {} : { from: select(from) }),
        direction: direction.toUpperCase(),
      },
    },
  ],
  // Taps only a switch in the other state, so setting one already set changes nothing.
  setSwitch: ({ target, on, after = [] }, context) => [
    SETTLE,
    {
      runFlow: {
        when: { visible: switchIn(context.select(target), !on) },
        commands: [
          { tapOn: switchIn(context.select(target), !on) },
          ...after.flatMap((action) => commandsOf(action, context)),
        ],
      },
    },
    { extendedWaitUntil: { visible: switchIn(context.select(target), on), timeout: SHOW_MS } },
  ],
  expectSwitch: ({ target, on }, { select }) => [
    { extendedWaitUntil: { visible: switchIn(select(target), on), timeout: SHOW_MS } },
  ],
  setNetwork: ({ online }) => [online ? ONLINE : { setAirplaneMode: 'enabled' }],
  back: () => ['back'],
  openLink: ({ url }) => [{ openLink: url }],
  background: () => [{ pressKey: 'Home' }],
  hideKeyboard: () => ['hideKeyboard'],
  wait: ({ ms }) =>
    ms >= 1000
      ? [
          {
            extendedWaitUntil: {
              visible: '__story_contract_sleep__',
              timeout: ms,
              optional: true,
            },
          },
        ]
      : [{ waitForAnimationToEnd: { timeout: ms } }],
  runFixture: ({ name, params }, { script }) => script(name, params),
  // Fixture parameters are text, as the fixture service takes them.
  setDevSwitch: ({ name, on }, { script }) => script('dev-switch', { name, on: String(on) }),
};

/**
 * Maestro's `text` matches visible text and accessibility labels alike, as a regular
 * expression the whole text must match: a story's text is escaped to be meant literally, and
 * a pattern goes as it is.
 */
const SELECTORS: Readonly<Record<Target['by'], (value: string) => Record<string, string>>> = {
  text: (value) => ({ text: escapeRegex(value) }),
  label: (value) => ({ text: escapeRegex(value) }),
  pattern: (value) => ({ text: value }),
  id: (value) => ({ id: value }),
};

const CONFIG = 'config.yaml';
// biome-ignore lint/suspicious/noTemplateCurlyInString: Maestro's variable, filled in by `-e APP_ID=…`
const APP_ID = '${APP_ID}';
/** A flow under its area, or under its namespace and area: both, so a switch cleans up. */
const FLOW = /^(?:[a-z0-9-]+\/)?[a-z0-9-]+\/[^/]+\.yaml$/;
/** Every command written out in full: Maestro reads no YAML aliases (`*a1`) and parses YAML 1.1 booleans (`Yes`/`No`/`On`/`Off`). */
const DUMP = { lineWidth: 0, aliasDuplicateObjects: false, version: '1.1' } as const;

const commandsOf = (action: Action, context: Context): readonly Command[] =>
  (COMMANDS[action.kind] as (action: Action, context: Context) => readonly Command[])(
    action,
    context,
  );

const flowHeader = (plan: ExecutionPlan, context: Context) => ({
  appId: APP_ID,
  name: `${plan.storyId}: ${plan.scenario}`,
  tags: [
    'story',
    plan.area,
    plan.storyId,
    ...context.namespaceTags(plan),
    ...(plan.requirements.some((item) => categoryOf(item.kind) === 'physical-device')
      ? ['device']
      : []),
  ],
  // A flow that took the device offline puts it back however it ends, so the next one starts online.
  ...(plan.actions.some((action) => action.kind === 'setNetwork')
    ? { onFlowComplete: [ONLINE] }
    : {}),
});

/** What a flow's setup is, after its launch: the fixtures and switches that set the story up. */
const SETUP: ReadonlySet<ActionKind> = new Set(['runFixture', 'setDevSwitch']);

/** Where the story's steps begin: after the launch and the setup that follows it. */
const stepsAt = (actions: readonly Action[]): number => {
  if (actions[0]?.kind !== 'launch') return -1;
  const first = actions.findIndex((action, index) => index > 0 && !SETUP.has(action.kind));
  return first === -1 ? actions.length : first;
};

/** The flow's commands, with its story markers where its setup, its steps and it end. */
const commandsOfFlow = (plan: ExecutionPlan, context: Context): Command[] => {
  const steps = stepsAt(plan.actions);
  const marked = plan.actions.flatMap((action, index) => [
    ...(index === steps ? context.story(plan, 'steps') : []),
    ...commandsOf(action, { ...context, afterLaunch: plan.actions[index - 1]?.kind === 'launch' }),
    ...(index === 0 && steps !== -1 ? context.story(plan, 'setup') : []),
  ]);
  if (steps === -1) return marked;
  return [
    ...marked,
    ...(steps === plan.actions.length ? context.story(plan, 'steps') : []),
    ...context.story(plan, 'end'),
  ];
};

const renderFlow = (plan: ExecutionPlan, context: Context): string =>
  [
    `# Generated by story-contract from ${plan.storyId}, scenario "${plan.scenario}".`,
    '# Do not edit: change the step library, an override or the story, then compile again.',
    stringify(flowHeader(plan, context), DUMP).trimEnd(),
    '---',
    stringify(commandsOfFlow(plan, context), DUMP),
  ].join('\n');

const renderConfig = (glob: string): string =>
  [
    '# Generated by story-contract: every flow compiled from the user stories. Do not edit.',
    stringify({ flows: [glob] }, DUMP),
  ].join('\n');

/** The flows' folders under the flows directory: the area, under its namespace if any. */
const LAYOUTS = {
  flat: { glob: '*/*.yaml', up: '../' },
  namespaced: { glob: '*/*/*.yaml', up: '../../' },
} as const;

type Layout = (typeof LAYOUTS)[keyof typeof LAYOUTS];

const contextOf = (
  { selectors, fixtureScript, fixtureFlows, namespaces, storyScript }: MaestroOptions,
  layout: Layout,
): Context => ({
  afterLaunch: false,
  namespaceTags: (plan) =>
    namespaces === null ? [] : [`${namespaces.tag}:${String(plan.namespace)}`],
  select: (selector) => {
    const target = selectors.target(selector);
    return SELECTORS[target.by](target.value);
  },
  exact: (selector) => {
    const target = selectors.target(selector);
    return target.by === 'text' || target.by === 'label'
      ? { select: { text: `(?-i)${escapeRegex(target.value)}` }, text: target.value }
      : null;
  },
  script: (fixture, params) => [
    {
      runScript: {
        file: `${layout.up}${fixtureScript}`,
        env: { FIXTURE: fixture, FIXTURE_PARAMS: JSON.stringify(params) },
      },
    },
    ...(Object.hasOwn(fixtureFlows, fixture)
      ? [{ runFlow: { file: `${layout.up}${fixtureFlows[fixture]}` } }]
      : []),
  ],
  story: (plan, phase) =>
    storyScript === null
      ? []
      : [
          {
            runScript: {
              file: `${layout.up}${storyScript}`,
              env: { STORY: flowStem(plan), PHASE: phase },
            },
          },
        ],
});

export const maestroYamlEmitter = (options: MaestroOptions): Emitter => {
  const layout = options.namespaces === null ? LAYOUTS.flat : LAYOUTS.namespaced;
  const context = contextOf(options, layout);
  return {
    emit: (plans): OutputFile[] => [
      { path: CONFIG, bytes: toBytes(renderConfig(layout.glob)) },
      ...plans.map((plan) => ({
        path: `${flowStem(plan)}.yaml`,
        bytes: toBytes(renderFlow(plan, context)),
      })),
    ],
    owns: (path) => path === CONFIG || FLOW.test(path),
  };
};
