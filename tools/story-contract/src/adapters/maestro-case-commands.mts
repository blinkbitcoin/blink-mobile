import { caseLabel } from '../domain/casing.mts';
import type { Selector } from '../domain/ir.mts';

/*
 * Text a flow taps, scrolls to or checks for, matched in the story's case first and in any
 * case only as a fallback the run warns about (`domain/casing.mts`): Maestro matches text
 * whatever its case, so a heading and a row that differ only in case are otherwise one.
 */

/** A Maestro command: a bare name (`back`) or a one-key mapping (`tapOn: …`). */
export type MaestroCommand = string | Readonly<Record<string, unknown>>;

type Command = MaestroCommand;

/** A text selector in the story's case alone, and the text as the story wrote it. */
export type ExactText = {
  readonly select: Readonly<Record<string, string>>;
  readonly text: string;
};

export type CaseContext = {
  readonly select: (selector: Selector) => Readonly<Record<string, string>>;
  /** The selector in the story's case alone; null for one that is not a plain text or label. */
  readonly exact: (selector: Selector) => ExactText | null;
};

/**
 * How long a flow lets the screen settle before a step that a screen still drawing would
 * fool: a scroll (which only moves down, so it passes a row drawn after it started), a check
 * that something is absent (true of anything not drawn yet) and a choice between texts that
 * differ in case. It returns as soon as the screen is still.
 */
export const SETTLE_MS = 5000;

export const SETTLE: Command = { waitForAnimationToEnd: { timeout: SETTLE_MS } };

/** The flow variable that says whether the text was on screen in the story's case. */
const FOUND = 'output.storyContractExactCase';

/**
 * A tap on the text in the story's case when the screen has it, else on it in any case under
 * the fallback's label: decided once, before either taps, as the first tap changes the screen.
 */
export const tapCommands = (target: Selector, context: CaseContext): readonly Command[] => {
  const exact = context.exact(target);
  if (exact === null) return [{ tapOn: context.select(target) }];
  return [
    SETTLE,
    { evalScript: `\${${FOUND} = false}` },
    {
      runFlow: {
        when: { visible: exact.select },
        commands: [{ evalScript: `\${${FOUND} = true}` }],
      },
    },
    { runFlow: { when: { true: `\${${FOUND}}` }, commands: [{ tapOn: exact.select }] } },
    {
      runFlow: {
        label: caseLabel(exact.text),
        when: { true: `\${!${FOUND}}` },
        commands: [{ tapOn: context.select(target) }],
      },
    },
  ];
};

/** Runs only when the text is not on screen in the story's case, so the run warns.
 *  Checks `visible` (fast when exact case matches) rather than `notVisible` (which polls
 *  5s and false-fails transient screens like Sent, Email verified, or toasts). */
export const caseCheck = (target: Selector, context: CaseContext): readonly Command[] => {
  const exact = context.exact(target);
  return exact === null
    ? []
    : [
        { evalScript: `\${${FOUND} = false}` },
        {
          runFlow: {
            when: { visible: exact.select },
            commands: [{ evalScript: `\${${FOUND} = true}` }],
          },
        },
        {
          runFlow: {
            label: caseLabel(exact.text),
            when: { true: `\${!${FOUND}}` },
            commands: [{ evalScript: `\${true}` }],
          },
        },
      ];
};

/** Runs `commands` only when `selector` is not already visible on screen. */
const whenNotVisible = (
  selector: Readonly<Record<string, string>>,
  commands: readonly Command[],
): readonly Command[] => [
  SETTLE,
  { evalScript: `\${${FOUND} = false}` },
  {
    runFlow: {
      when: { visible: selector },
      commands: [{ evalScript: `\${${FOUND} = true}` }],
    },
  },
  { runFlow: { when: { true: `\${!${FOUND}}` }, commands } },
];

/**
 * Scrolls to the text in the story's case; failing that, to it in any case, warned.
 * Checks whether the target is already visible first so `scrollUntilVisible` with
 * `centerElement: true` never swipes past elements already at the top of a scroll view.
 */
export const scrollCommands = (
  until: Selector,
  context: CaseContext,
  direction?: 'up' | 'down',
): readonly Command[] => {
  const dir = direction === 'up' ? { direction: 'UP', speed: 90 } : {};
  const exact = context.exact(until);
  if (exact === null) {
    const selector = context.select(until);
    return whenNotVisible(selector, [
      { scrollUntilVisible: { element: selector, ...dir, centerElement: true } },
    ]);
  }
  return whenNotVisible(exact.select, [
    { scrollUntilVisible: { element: exact.select, ...dir, centerElement: true, optional: true } },
    {
      runFlow: {
        label: caseLabel(exact.text),
        when: { notVisible: exact.select },
        commands: [
          { scrollUntilVisible: { element: context.select(until), ...dir, centerElement: true } },
        ],
      },
    },
  ]);
};
