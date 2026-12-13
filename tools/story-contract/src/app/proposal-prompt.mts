import { imageMediaType, type ShotImage } from '../domain/llm.mts';
import type { ProposalBatch, ScenarioRef } from '../domain/proposal-batches.mts';
import { REQUIREMENT_CATEGORIES } from '../domain/requirements.mts';

/*
 * The text a proposer is sent. The context is the same for every batch of a run (the rules,
 * the DSL as the library documents and types it, the consumer's step library and helpers,
 * the app's strings and its screen map), so it comes first and in a fixed order, where a
 * provider can cache it.
 * The batch prompt carries the patterns, their stories and the screenshots' names.
 */

export type SourceText = { readonly name: string; readonly text: string };

export type ContextSources = {
  /** The DSL's documentation and types, read from the library itself, so they stay in sync. */
  readonly reference: readonly SourceText[];
  /** The consumer's modules its step library imports helpers from (routes, app strings). */
  readonly helpers: readonly SourceText[];
  /** The step library as it is, as examples to follow. */
  readonly library: readonly SourceText[];
  /** The app's UI strings, the only text a step may look for on screen. */
  readonly strings: readonly string[];
  /** The app map as `AppMap.describe` renders it: the screens `navigateTo` reaches. */
  readonly appMap: string;
  /** The fixtures and their parameters, as `describeFixtures` renders them; empty for none. */
  readonly fixtures: string;
};

/** Longer strings are prose (articles, quizzes), not labels a step looks for. */
export const MAX_STRING_LENGTH = 120;

const RULES = `You extend a deterministic step library. It turns the Gherkin user stories of a mobile app into end-to-end test plans: each step line is matched by one definition, whose builder returns platform-neutral IR actions. You are given batches of step patterns no definition matches yet. Propose definitions a reviewer can accept as they are.

Rules for a definition:
1. It is exactly one call of step(...), Given(...), When(...) or Then(...) from the DSL below, as TypeScript. It may use only names the DSL and the helper modules below export: no imports, no other top-level names, no template literals, no loops, nothing async.
2. Its expression is a Cucumber Expression ({string} captures quoted text, {int}, {word}). It must match the pattern's lines, and must not also match lines the existing library already resolves: two matching definitions are an error.
3. Text it looks for on screen (text(...) and a11y(...)) must be one of the app's strings listed below (case is ignored; a translation's {placeholders} may be filled in). Never invent UI text. When the text comes from the step line, the library checks it against the app itself. For a label only partly fixed (an amount, a name), use textStartsWith(prefix) or textMatches(pattern): either must match one of the app's strings as written, with .+ where it has a {placeholder}.
4. Reach a screen through the app map below with the builder's context: (screen, { navigateTo }) => navigateTo(screen), or ({ navigateTo }) => navigateTo('Settings') for a step without parameters. navigateTo takes a route or a title from the map and answers the whole path from the start plus a check of the screen's first landmark, or null for a screen the map cannot reach, which declines the step. Never spell out taps to reach a screen the map has; a screen it lacks is the map's to add, not yours. A builder answers null to decline a line it cannot plan.
5. Declare what a step needs with requires: physical-device:camera (scanner, camera), physical-device:biometrics, physical-device:nfc, credentials:breez (a non-custodial wallet), backend:card (anything about the card), and so on, through device(...), backend(...), credentials(...) and platform(...). Categories: ${REQUIREMENT_CATEGORIES.join(', ')}.
6. State the app cannot reach by tapping (an account, a balance) comes from fixtures, as the existing library seeds an account: runFixture(name, params) in the builder, or fixture(name, params) in its options. Use only the fixtures and parameters listed below, with text values: no others exist, and a proposal asking for another is rejected. State they cannot make is a step to leave out.
7. Give each definition one to three examples: lines copied exactly from the batch, with the JSON array of IR actions each resolves to (fixture actions first, then the builder's), in the shapes of ir.mts, such as [{"kind":"tap","target":{"kind":"text","value":"Send"}}].

Overrides: for a scenario of the batch that no general definition expresses faithfully, you may propose an override instead: the scenario's key as given, its requirements, and the JSON array of IR actions of the whole scenario (the flow already starts with a clean launch).

Leave out anything you are not sure of: a wrong step is worse than a pending one. Every proposal is type-checked, run through the step tester and reviewed by a person before it is used. Answer with JSON only, in the schema given.`;

const fenced = ({ name, text }: SourceText, language: string): string =>
  `### ${name}\n\n\`\`\`${language}\n${text.trimEnd()}\n\`\`\``;

const section = (title: string, parts: readonly string[]): string =>
  [`## ${title}`, ...parts].join('\n\n');

/** The shared context of every request of a run. */
export const renderContext = (sources: ContextSources): string => {
  const strings = sources.strings.filter((value) => value.length <= MAX_STRING_LENGTH);
  return [
    RULES,
    section(
      'The DSL',
      sources.reference.map((source) => fenced(source, source.name.endsWith('.md') ? 'md' : 'ts')),
    ),
    section(
      'Helper modules the step library imports',
      sources.helpers.map((source) => fenced(source, 'ts')),
    ),
    section(
      'The step library as it is',
      sources.library.map((source) => fenced(source, 'ts')),
    ),
    section("The app's strings", [JSON.stringify(strings)]),
    ...(sources.appMap === ''
      ? []
      : [
          section("The app's screens (the app map navigateTo reads)", [
            'Each screen: its route [navigator], its titles, then its path from the start (› between actions), what it shows and what it needs.',
            sources.appMap,
          ]),
        ]),
    ...(sources.fixtures === ''
      ? []
      : [
          section('The fixtures and the parameters they take (the only state a step can set up)', [
            sources.fixtures,
          ]),
        ]),
  ].join('\n\n');
};

/** A story of the batch: its feature file as imported, and the screenshots it has on disk. */
export type BatchStory = {
  readonly id: string;
  readonly feature: string;
  readonly shots: readonly string[];
};

const patternLines = (batch: ProposalBatch): string[] =>
  batch.patterns.map((item, index) =>
    [
      `${index + 1}. \`${item.pattern}\` (${item.count} steps)`,
      ...item.lines.map((line) => `   - line: \`${line}\``),
      `   - scenarios: ${item.scenarios.map((scenario: ScenarioRef) => scenario.key).join(', ')}`,
    ].join('\n'),
  );

const storyBlock = (story: BatchStory): string =>
  `### ${story.id}\n\n\`\`\`gherkin\n${story.feature.trimEnd()}\n\`\`\``;

const shotsLine = (images: readonly ShotImage[], take: boolean): string => {
  if (!take) return 'No screenshots are attached: this provider takes text only.';
  if (images.length === 0) return 'No screenshots are attached: these stories have none.';
  const names = images.map((image) => image.path.slice(image.path.lastIndexOf('/') + 1));
  return `Screenshots attached, in order: ${names.join(', ')}.`;
};

export type BatchPrompt = {
  readonly batch: ProposalBatch;
  readonly stories: readonly BatchStory[];
  readonly images: readonly ShotImage[];
  /** Whether the provider takes images; without, the prompt says so. */
  readonly withImages: boolean;
};

export const renderBatchPrompt = ({ batch, stories, images, withImages }: BatchPrompt): string =>
  [
    `# Batch ${batch.name}`,
    section('Pending patterns, most frequent first', patternLines(batch)),
    section('The stories they come from', stories.map(storyBlock)),
    section('Screenshots', [shotsLine(images, withImages)]),
  ].join('\n\n');

/** The images of the stories, first shot of each, at most `max`, of a known image type. */
export const batchImages = (
  stories: readonly BatchStory[],
  directory: string,
  max: number,
): ShotImage[] =>
  stories
    .flatMap((story) => story.shots.slice(0, 1))
    .flatMap((shot) => {
      const mediaType = imageMediaType(shot);
      return mediaType === null ? [] : [{ path: `${directory}/${shot}`, mediaType }];
    })
    .slice(0, max);
