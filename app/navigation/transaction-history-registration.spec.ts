import { readFileSync } from 'node:fs';

// Pinned with a source-level assertion, like the other registrations here: rendering
// RootNavigator would mean mocking dozens of screens and providers.
describe('transaction history registration in root-navigator', () => {
  const navigatorSource = readFileSync(require.resolve('@app/navigation/root-navigator'), 'utf8');

  const registration = (route: string) => {
    const routeIndex = navigatorSource.indexOf(`name="${route}"`);
    const nextRouteIndex = navigatorSource.indexOf('name="', routeIndex + 1);
    return navigatorSource.slice(routeIndex, nextRouteIndex);
  };

  /** On the native stack, "modal" is an iOS page sheet: it stops short of the top and
   *  draws a rounded edge over the black screen under it. The history slides up and
   *  covers the whole screen. */
  it('opens full screen on iOS, not as a page sheet', () => {
    const options = registration('transactionHistory');

    expect(options).toContain("presentation: 'fullScreenModal'");
    expect(options).toContain("animation: 'slide_from_bottom'");
  });
});
