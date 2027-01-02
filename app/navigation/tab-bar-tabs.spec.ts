import { readFileSync } from 'node:fs';

import { it } from '@jest/globals';

// Rendering the full PrimaryNavigator would require mocking every tab screen and the home
// gate, so the tab definitions are pinned at source level, as in header-fonts.spec.
describe('bottom tab bar tabs in root-navigator', () => {
  const source = readFileSync(require.resolve('@app/navigation/root-navigator'), 'utf8');

  const tabScreen = (name: string) => {
    const block = new RegExp(`<Tab\\.Screen\\s+name="${name}"[\\s\\S]*?\\n        />`).exec(
      source,
    )?.[0];
    expect(block).toBeDefined();
    return block as string;
  };

  it.each([
    ['Home', 'HomeScreen', 'WalletIcon'],
    ['People', 'PeopleScreen', 'ContactsIcon'],
    ['Map', 'MapScreen', 'MapIcon'],
    ['Earn', 'EarnScreen', 'LearnIcon'],
  ])('labels the %s tab with LL.%s.title() and draws %s', (route, section, icon) => {
    const tab = tabScreen(route);

    expect(tab).toContain(`title: LL.${section}.title()`);
    expect(tab).toContain(`tabBarAccessibilityLabel: LL.${section}.title()`);
    expect(tab).toContain(`tabBarButtonTestID: LL.${section}.title()`);
    expect(tab).toMatch(new RegExp(`<${icon}\\s`));
  });

  it('draws the Contacts tab as a plain icon, with no notification dot', () => {
    expect(source).not.toContain('PeopleTabIcon');
    expect(tabScreen('People')).not.toContain('innerCircle');
    expect(() => require.resolve('@app/screens/people-screen/tab-icon')).toThrow();
  });
});
