/*
 * The commands the Maestro emitter writes for text it prefers in the story's case
 * (src/adapters/maestro-case-commands.mts), spelled out for the emitter's snapshots.
 */

/** A tap on the text as Maestro has it (escaped): in the story's case first, else any, warned. */
export const tapping = (shown: string, label = shown) =>
  [
    '- waitForAnimationToEnd:',
    '    timeout: 5000',
    `- evalScript: ${'$'}{output.storyContractExactCase = false}`,
    '- runFlow:',
    '    when:',
    '      visible:',
    `        text: (?-i)${shown}`,
    '    commands:',
    `      - evalScript: ${'$'}{output.storyContractExactCase = true}`,
    '- runFlow:',
    '    when:',
    `      "true": ${'$'}{output.storyContractExactCase}`,
    '    commands:',
    '      - tapOn:',
    `          text: (?-i)${shown}`,
    '- runFlow:',
    `    label: 'story-contract: case differs: "${label}"'`,
    '    when:',
    `      "true": ${'$'}{!output.storyContractExactCase}`,
    '    commands:',
    '      - tapOn:',
    `          text: ${shown}`,
    '',
  ].join('\n');

/** What warns when the text is on screen only in another case. */
export const caseCheck = (shown: string) =>
  [
    `- evalScript: ${'$'}{output.storyContractExactCase = false}`,
    '- runFlow:',
    '    when:',
    '      visible:',
    `        text: (?-i)${shown}`,
    '    commands:',
    `      - evalScript: ${'$'}{output.storyContractExactCase = true}`,
    '- runFlow:',
    `    label: 'story-contract: case differs: "${shown}"'`,
    '    when:',
    `      "true": ${'$'}{!output.storyContractExactCase}`,
    '    commands:',
    `      - evalScript: ${'$'}{true}`,
    '',
  ].join('\n');

/** A scroll to text when not already visible: in the story's case first (if `exact`), else any. */
export const scrolling = (shown: string, exact = true) => {
  const target = exact ? `(?-i)${shown}` : shown;
  const inner = exact
    ? [
        '      - scrollUntilVisible:',
        '          element:',
        `            text: ${target}`,
        '          centerElement: true',
        '          optional: true',
        '      - runFlow:',
        `          label: 'story-contract: case differs: "${shown}"'`,
        '          when:',
        '            notVisible:',
        `              text: ${target}`,
        '          commands:',
        '            - scrollUntilVisible:',
        '                element:',
        `                  text: ${shown}`,
        '                centerElement: true',
      ]
    : [
        '      - scrollUntilVisible:',
        '          element:',
        `            text: ${target}`,
        '          centerElement: true',
      ];
  return [
    '- waitForAnimationToEnd:',
    '    timeout: 5000',
    `- evalScript: ${'$'}{output.storyContractExactCase = false}`,
    '- runFlow:',
    '    when:',
    '      visible:',
    `        text: ${target}`,
    '    commands:',
    `      - evalScript: ${'$'}{output.storyContractExactCase = true}`,
    '- runFlow:',
    '    when:',
    `      "true": ${'$'}{!output.storyContractExactCase}`,
    '    commands:',
    ...inner,
    '',
  ].join('\n');
};
