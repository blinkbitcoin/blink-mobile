import {
  CirclesFixtureMode,
  getCirclesFixtureMode,
  setCirclesFixtureMode,
} from './circles-fixture';

describe('circles-fixture', () => {
  afterEach(() => {
    setCirclesFixtureMode(CirclesFixtureMode.Off);
  });

  it('defaults to off and updates mode', () => {
    expect(getCirclesFixtureMode()).toBe(CirclesFixtureMode.Off);
    setCirclesFixtureMode(CirclesFixtureMode.Active);
    expect(getCirclesFixtureMode()).toBe(CirclesFixtureMode.Active);
  });
});
