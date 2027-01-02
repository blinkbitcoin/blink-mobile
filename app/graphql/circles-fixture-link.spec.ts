import { circlesFixtureLinksFor } from './circles-fixture-link';

describe('circles-fixture-link', () => {
  it('returns links for Local/Staging and empty for Main', () => {
    expect(circlesFixtureLinksFor('Local')).toHaveLength(1);
    expect(circlesFixtureLinksFor('Main')).toHaveLength(0);
  });
});
