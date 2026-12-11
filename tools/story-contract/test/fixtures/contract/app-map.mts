/**
 * The app map of the fixture contract, as a consumer generates one from its app's source:
 * Home is a tab, Settings sits above the tabs, the security screen is a row of Settings.
 */
const tap = (kind: 'text' | 'a11yLabel', value: string) => ({ kind, value });

export default {
  navigators: [
    { name: 'Root', kind: 'stack', host: null },
    { name: 'Tabs', kind: 'tabs', host: 'Primary' },
  ],
  screens: [
    {
      route: 'Primary',
      navigator: 'Root',
      titles: [],
      reach: null,
      landmarks: [],
      requires: [],
    },
    {
      route: 'Home',
      navigator: 'Tabs',
      titles: ['Home'],
      reach: { from: null, actions: [{ kind: 'tap', target: tap('a11yLabel', 'Home') }] },
      landmarks: [],
      requires: [],
    },
    {
      route: 'settings',
      navigator: 'Root',
      titles: ['Settings'],
      reach: { from: 'Home', actions: [{ kind: 'tap', target: tap('a11yLabel', 'Settings') }] },
      landmarks: [tap('text', 'Settings')],
      requires: [],
    },
    {
      route: 'security',
      navigator: 'Root',
      titles: ['Security and Privacy'],
      reach: {
        from: 'settings',
        actions: [{ kind: 'tap', target: tap('text', 'Security and Privacy') }],
      },
      landmarks: [tap('text', 'Biometric')],
      requires: [],
    },
    {
      route: 'accountScreen',
      navigator: 'Root',
      titles: ['Account'],
      reach: null,
      landmarks: [],
      requires: [],
    },
  ],
};
