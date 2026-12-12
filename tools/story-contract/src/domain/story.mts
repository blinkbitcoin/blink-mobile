import { contentHash } from './hash.mts';

export type StoryGroup = { readonly name: string; readonly slug: string };

/** The `_Key_` and `_Key: value_` lines under a story heading, keyed by the slug of Key. */
export type StoryMetadata = Readonly<Record<string, string | true>>;

/** One user story as its author wrote it: prose plus one Gherkin block, kept verbatim. */
export type Story = {
  readonly id: string;
  readonly area: string;
  readonly title: string;
  readonly group: StoryGroup | null;
  readonly metadata: StoryMetadata;
  readonly prose: readonly string[];
  readonly gherkin: readonly string[];
  readonly origin: { readonly file: string; readonly line: number };
};

export type AreaDocument = {
  readonly area: string;
  readonly title: string;
  readonly stories: readonly Story[];
};

/** A Gherkin step's argument: a doc string or a data table under the step line. */
export type StepArgument =
  | { readonly kind: 'docString'; readonly content: string; readonly mediaType: string | null }
  | { readonly kind: 'dataTable'; readonly rows: readonly (readonly string[])[] };

export type Step = {
  readonly keyword: string;
  readonly text: string;
  readonly argument?: StepArgument;
};

export type Scenario = {
  readonly name: string;
  /** Every step it runs: its Background's first (the feature's, then its Rule's), then its own. */
  readonly steps: readonly Step[];
  readonly hash: string;
  /** How many of its first steps come from a Background; absent when none do. */
  readonly background?: number;
  /** The tags of its Rule, then its own and its Examples', with their `@`; absent when none. */
  readonly tags?: readonly string[];
};

/** What a Gherkin parser reads back from a feature file. */
export type ParsedFeature = {
  readonly name: string;
  readonly tags: readonly string[];
  readonly scenarios: readonly Scenario[];
};

const DOC_STRING_FENCE = '"""';

/** How an argument reads in a feature file, so a change to it changes the scenario's hash. */
const argumentLines = (argument: StepArgument | undefined): string[] => {
  if (argument === undefined) return [];
  if (argument.kind === 'docString')
    return [DOC_STRING_FENCE, ...argument.content.split('\n'), DOC_STRING_FENCE];
  return argument.rows.map((row) => `| ${row.join(' | ')} |`);
};

const stepLines = (step: Step): string[] => [
  `${step.keyword} ${step.text}`,
  ...argumentLines(step.argument),
];

const STEP_LINE = /^(Given|When|Then|And|But|\*) (.+)$/;

/** A Gherkin step line (`When I tap "Send"`) as a step, or null when it is not one. */
export const parseStepLine = (line: string): Step | null => {
  const match = STEP_LINE.exec(line.trim());
  return match === null ? null : { keyword: match[1] as string, text: match[2] as string };
};

/** The hash of a scenario's name and steps; a step's argument counts only when it has one. */
export const scenarioHash = (name: string, steps: readonly Step[]): string =>
  contentHash([name, ...steps.flatMap(stepLines)].join('\n'));

/** The hash of what the author wrote; it ignores where the story came from and its shots. */
export const storyHash = (story: Story): string =>
  contentHash([story.title, ...story.prose, ...story.gherkin].join('\n'));
