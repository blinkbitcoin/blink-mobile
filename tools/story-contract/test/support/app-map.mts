/** A small app map, as a consumer would generate it: tabs, a stack above them, a deep screen. */

const tap = (kind: 'text' | 'a11yLabel', value: string) => ({
  kind: 'tap',
  target: { kind, value },
});

export const NAVIGATORS = [
  { name: 'Root', kind: 'stack', host: null },
  { name: 'Tabs', kind: 'tabs', host: 'Primary' },
];

export const SCREENS = [
  {
    route: 'Primary',
    navigator: 'Root',
    titles: ['Home'],
    reach: null,
    landmarks: [],
    requires: [],
  },
  {
    route: 'Home',
    navigator: 'Tabs',
    titles: ['Home'],
    reach: { from: null, actions: [tap('a11yLabel', 'Home')] },
    landmarks: [{ kind: 'text', value: 'Send' }],
    requires: [],
  },
  {
    route: 'settings',
    navigator: 'Root',
    titles: ['Settings'],
    reach: { from: 'Home', actions: [tap('a11yLabel', 'Settings')] },
    landmarks: [{ kind: 'text', value: 'Settings' }],
    requires: [],
  },
  {
    route: 'security',
    navigator: 'Root',
    titles: ['Security and Privacy', 'security screen'],
    reach: {
      from: 'settings',
      actions: [
        { kind: 'scroll', until: { kind: 'text', value: 'Security and Privacy' } },
        tap('text', 'Security and Privacy'),
      ],
    },
    landmarks: [],
    requires: [],
  },
  {
    route: 'cardDashboard',
    navigator: 'Root',
    titles: ['Card'],
    reach: { from: 'Home', actions: [tap('text', 'Card')] },
    landmarks: [{ kind: 'a11yLabel', value: 'Card' }],
    requires: ['backend:card'],
  },
  {
    route: 'cardLimits',
    navigator: 'Root',
    titles: ['Card limits'],
    reach: { from: 'cardDashboard', actions: [tap('text', 'Limits')] },
    landmarks: [],
    requires: ['backend:card'],
  },
  {
    route: 'statements',
    navigator: 'Root',
    titles: ['Statements', 'Transfer'],
    reach: null,
    landmarks: [],
    requires: [],
  },
  {
    route: 'transfer',
    navigator: 'Root',
    titles: ['Transfer'],
    reach: { from: 'Home', actions: [tap('text', 'Transfer')] },
    landmarks: [],
    requires: [],
  },
  {
    route: 'convert',
    navigator: 'Root',
    titles: ['Swap'],
    reach: { from: 'Home', actions: [tap('text', 'Convert')] },
    landmarks: [],
    requires: [],
  },
  {
    route: 'exchange',
    navigator: 'Root',
    titles: ['Swap'],
    reach: { from: 'Home', actions: [tap('text', 'Exchange')] },
    landmarks: [],
    requires: [],
  },
  {
    route: 'statementLine',
    navigator: 'Root',
    titles: ['Statement line'],
    reach: { from: 'statements', actions: [tap('text', 'Line')] },
    landmarks: [],
    requires: [],
  },
];

export const APP_MAP = { navigators: NAVIGATORS, screens: SCREENS };

/** A map whose paths hold for some namespaces only: a logged-out and an account-holder way in. */
export const CONDITIONAL_MAP = {
  navigators: [{ name: 'Root', kind: 'stack', host: null }],
  screens: [
    {
      route: 'Home',
      navigator: 'Root',
      titles: [],
      reach: { from: null, actions: [] },
      landmarks: [],
      requires: [],
    },
    {
      route: 'profile',
      navigator: 'Root',
      titles: [],
      reach: { from: 'Home', actions: [tap('a11yLabel', 'Profile')] },
      landmarks: [],
      requires: [],
    },
    {
      route: 'terms',
      navigator: 'Root',
      titles: ['Terms'],
      reach: [
        { from: 'Home', actions: [tap('text', 'Log in')], namespaces: ['logged-out'] },
        {
          from: 'profile',
          actions: [tap('text', 'Add account')],
          namespaces: ['custodial', 'non-custodial'],
        },
      ],
      landmarks: [],
      requires: [],
    },
    {
      route: 'wallet',
      navigator: 'Root',
      titles: [],
      reach: { from: 'terms', actions: [tap('text', 'Accept')] },
      landmarks: [],
      requires: [],
    },
  ],
};
