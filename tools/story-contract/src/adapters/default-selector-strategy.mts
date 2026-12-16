import { fail } from '../domain/errors.mts';
import { type Selector, selectorPattern } from '../domain/ir.mts';
import type { SelectorStrategy, Target } from '../ports/selector-strategy.mts';

const pattern = (selector: Selector): Target => ({
  by: 'pattern',
  value: selectorPattern(selector) as string,
});

/**
 * Text and accessibility labels as they are; a prefix or a pattern as the regular expression
 * the whole text must match. A design id has no strategy yet: the design
 * export (SVG/Figma) that maps it to the screen is a later phase (docs/roadmap.md).
 */
const TARGETS: Readonly<Record<Selector['kind'], (selector: Selector) => Target>> = {
  text: ({ value }) => ({ by: 'text', value }),
  dynamicText: ({ value }) => ({ by: 'text', value }),
  textStartsWith: pattern,
  textMatches: pattern,
  dynamicTextMatches: pattern,
  a11yLabel: ({ value }) => ({ by: 'label', value }),
  designId: ({ value }) =>
    fail(
      'unsupported',
      `designId selectors are not supported yet ("${value}"): a design-export strategy comes later`,
    ),
};

export const defaultSelectorStrategy = (): SelectorStrategy => ({
  target: (selector) => TARGETS[selector.kind](selector),
});
