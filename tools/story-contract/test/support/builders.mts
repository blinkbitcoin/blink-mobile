import type { Story } from '../../src/domain/story.mts';

export const story = (overrides: Partial<Story> = {}): Story => ({
  id: 'send-001',
  area: 'send',
  title: 'Paying an invoice',
  group: { name: 'Scanning', slug: 'scanning' },
  metadata: {},
  prose: ['Prose.'],
  gherkin: ['Feature: As a user, I want to pay', '', '  Scenario: Pay', '    When I pay'],
  origin: { file: 'send.md', line: 3 },
  ...overrides,
});
