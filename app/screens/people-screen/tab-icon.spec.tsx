import theme from '@app/rne-theme/theme';
import { PeopleTabIcon } from '@app/screens/people-screen/tab-icon';

import { ThemeProvider } from '@rn-vui/themed';
import { render } from '@testing-library/react-native';

const mockClient = { name: 'apollo-client' };
const mockUseInnerCircleValueQuery = jest.fn();
const mockUseCirclesQuery = jest.fn();
const mockSetInnerCircleCachedValue = jest.fn();

jest.mock('@apollo/client/react', () => ({
  useApolloClient: () => mockClient,
}));

jest.mock('@app/graphql/generated', () => ({
  useInnerCircleValueQuery: () => mockUseInnerCircleValueQuery(),
  useCirclesQuery: (options: unknown) => mockUseCirclesQuery(options),
}));

jest.mock('@app/graphql/client-only-query', () => ({
  setInnerCircleCachedValue: (...args: unknown[]) => mockSetInnerCircleCachedValue(...args),
}));

jest.mock('@app/assets/icons/people.svg', () => {
  const { View: MockView } = jest.requireActual('react-native');
  const MockPeopleIcon = (props: Record<string, unknown>) => <MockView {...props} />;
  return MockPeopleIcon;
});

/** Real translations so the icon's test id reads like production. */
jest.mock('@app/i18n/i18n-react', () => {
  const { loadLocale } = jest.requireActual('@app/i18n/i18n-util.sync');
  const { i18nObject } = jest.requireActual('@app/i18n/i18n-util');
  loadLocale('en');
  const LL = i18nObject('en');

  return { useI18nContext: () => ({ LL, locale: 'en' }) };
});

const cached = (innerCircleValue: number | undefined) => ({
  data: innerCircleValue === undefined ? undefined : { innerCircleValue },
});

const network = (innerCircleAllTimeCount: number | undefined) => ({
  data:
    innerCircleAllTimeCount === undefined
      ? undefined
      : { me: { defaultAccount: { welcomeProfile: { innerCircleAllTimeCount } } } },
});

const renderIcon = async (focused = false, color = '#123456') =>
  render(
    <ThemeProvider theme={theme}>
      <PeopleTabIcon color={color} focused={focused} />
    </ThemeProvider>,
  );

type HostNode = { props: { style?: unknown; testID?: string } };

/** The badge is the dot and ring drawn before the icon inside the wrapper view. */
const badgeViews = (view: Awaited<ReturnType<typeof renderIcon>>) => {
  const root = view.toJSON() as { children: HostNode[] };
  const children = root.children;
  expect(children[children.length - 1].props.testID).toBe('People');
  return children.slice(0, -1) as { props: { style: object[] } }[];
};

describe('PeopleTabIcon', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseInnerCircleValueQuery.mockReturnValue(cached(undefined));
    mockUseCirclesQuery.mockReturnValue(network(undefined));
  });

  it('draws the people icon in the given color with the screen title as its test id', async () => {
    const { getByTestId } = await renderIcon(false, '#abcdef');

    const icon = getByTestId('People');
    expect(icon.props.color).toBe('#abcdef');
    // The tab button reads its own label; the icon adds no second one.
    expect(icon.props.accessibilityLabel).toBeUndefined();
  });

  it('reads the circles query from the cache first', async () => {
    await renderIcon();

    expect(mockUseCirclesQuery).toHaveBeenCalledWith({ fetchPolicy: 'cache-first' });
  });

  it('shows the badge and seeds the cache with 0 when neither value is known', async () => {
    const view = await renderIcon();

    expect(badgeViews(view)).toHaveLength(2);
    expect(mockSetInnerCircleCachedValue).toHaveBeenCalledWith(mockClient, 0);
  });

  it('treats a cached 0 and a network 0 as unknown', async () => {
    mockUseInnerCircleValueQuery.mockReturnValue(cached(0));
    mockUseCirclesQuery.mockReturnValue(network(0));

    const view = await renderIcon();

    // A cached 0 coerces to -1, so the badge keeps showing for users with no inner circle.
    expect(badgeViews(view)).toHaveLength(2);
    expect(mockSetInnerCircleCachedValue).toHaveBeenLastCalledWith(mockClient, 0);
  });

  it('treats a network response without a welcome profile as unknown', async () => {
    mockUseCirclesQuery.mockReturnValue({ data: { me: { defaultAccount: null } } });

    const view = await renderIcon();

    expect(badgeViews(view)).toHaveLength(2);
    expect(mockSetInnerCircleCachedValue).toHaveBeenCalledWith(mockClient, 0);
  });

  it('hides the badge when the network count matches the cached count', async () => {
    mockUseInnerCircleValueQuery.mockReturnValue(cached(4));
    mockUseCirclesQuery.mockReturnValue(network(4));

    const view = await renderIcon();

    expect(badgeViews(view)).toHaveLength(0);
    expect(mockSetInnerCircleCachedValue).toHaveBeenCalledWith(mockClient, 4);
  });

  it('shows the badge and caches the new count when the inner circle grew', async () => {
    mockUseInnerCircleValueQuery.mockReturnValue(cached(4));
    mockUseCirclesQuery.mockReturnValue(network(6));

    const view = await renderIcon();

    expect(badgeViews(view)).toHaveLength(2);
    expect(mockSetInnerCircleCachedValue).toHaveBeenCalledWith(mockClient, 6);
  });

  it('caches -1 when only the cached count is known', async () => {
    mockUseInnerCircleValueQuery.mockReturnValue(cached(3));

    const view = await renderIcon();

    // The unknown network count overwrites a known cached count with -1.
    expect(badgeViews(view)).toHaveLength(2);
    expect(mockSetInnerCircleCachedValue).toHaveBeenCalledWith(mockClient, -1);
  });

  it('draws the badge in grey when the tab is not focused', async () => {
    const [dot, ring] = badgeViews(await renderIcon(false));

    expect(dot.props.style).toEqual([
      expect.objectContaining({ backgroundColor: theme.lightColors?.textMuted }),
      {},
    ]);
    expect(ring.props.style).toEqual([
      expect.objectContaining({ borderColor: theme.lightColors?.textMuted }),
      {},
    ]);
  });

  it('draws the badge in the primary color when the tab is focused', async () => {
    const [dot, ring] = badgeViews(await renderIcon(true));

    expect(dot.props.style[1]).toEqual({ backgroundColor: theme.lightColors?.accent });
    expect(ring.props.style[1]).toEqual({ borderColor: theme.lightColors?.accent });
  });
});
