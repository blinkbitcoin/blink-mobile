import TypesafeI18n from '@app/i18n/i18n-react';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { light } from '@app/rne-theme/colors';
import theme from '@app/rne-theme/theme';
import { CirclesDashboardScreen } from '@app/screens/people-screen/circles/circles-dashboard-screen';
import { ThemeProvider } from '@rn-vui/themed';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type React from 'react';
import { RefreshControl, type RefreshControlProps } from 'react-native';

// The RefreshControl element the screen hands its scroll view; the host scroll
// view carries it as a prop.
const refreshControl = () => {
  const scrollViews = screen.container.queryAll(
    (node) => node.type === 'RCTScrollView' && node.props.refreshControl !== undefined,
  );
  if (scrollViews.length !== 1) {
    throw new Error(`expected one scroll view with a refresh control, found ${scrollViews.length}`);
  }
  // The screen hands it an async handler, which the tests await.
  const element = scrollViews[0].props.refreshControl as React.ReactElement<
    Omit<RefreshControlProps, 'onRefresh'> & { onRefresh: () => Promise<void> }
  >;
  if (element.type !== RefreshControl) throw new Error('refreshControl is not a RefreshControl');
  return element;
};

const mockUseCirclesQuery = jest.fn();
const mockRefetch = jest.fn();
const mockUseIsAuthed = jest.fn();
const mockCircleReset = jest.fn();

type CircleProps = {
  heading: string;
  value: number;
  minValue: number;
  maxValue: number;
  description: string;
  subtitle: string;
  subtitleGreen: boolean;
  bubble: boolean;
  countUpDuration: number;
};
const mockCircleProps: CircleProps[] = [];

jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useCirclesQuery: (...args: unknown[]) => mockUseCirclesQuery(...args),
}));

jest.mock('@app/graphql/is-authed-context', () => ({
  useIsAuthed: () => mockUseIsAuthed(),
}));

jest.mock('@app/assets/logo/app-logo-dark.svg', () => {
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  const ReactActual = jest.requireActual<typeof import('react')>('react');
  return {
    __esModule: true,
    default: (props: { height: number }) =>
      ReactActual.createElement(Text, null, `dark-logo-${props.height}`),
  };
});
jest.mock('@app/assets/logo/blink-logo-light.svg', () => {
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  const ReactActual = jest.requireActual<typeof import('react')>('react');
  return {
    __esModule: true,
    default: (props: { height: number }) =>
      ReactActual.createElement(Text, null, `light-logo-${props.height}`),
  };
});

let mockModeOverride: 'light' | 'dark' | undefined;
jest.mock('@rn-vui/themed', () => {
  const actual = jest.requireActual('@rn-vui/themed');
  return {
    ...actual,
    useTheme: () => {
      const result = actual.useTheme();
      if (!mockModeOverride) return result;
      return { ...result, theme: { ...result.theme, mode: mockModeOverride } };
    },
  };
});

// gesture-handler's ScrollView sets state from a setImmediate, which React flags
// as an update outside act; the plain React Native ScrollView renders the same props.
jest.mock('react-native-gesture-handler', () => ({
  ...jest.requireActual('react-native-gesture-handler'),
  ScrollView: jest.requireActual<typeof import('react-native')>('react-native').ScrollView,
}));

jest.mock('@app/components/circle', () => {
  const ReactActual = jest.requireActual<typeof import('react')>('react');
  const { Text, View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    Circle: ReactActual.forwardRef((props: CircleProps, ref) => {
      mockCircleProps.push(props);
      ReactActual.useImperativeHandle(ref, () => ({
        reset: () => mockCircleReset(props.heading),
      }));
      return ReactActual.createElement(
        View,
        null,
        ReactActual.createElement(Text, null, `circle ${props.heading}: ${props.value}`),
        ReactActual.createElement(Text, null, `subtitle ${props.heading}: [${props.subtitle}]`),
      );
    }),
  };
});

jest.mock('@app/components/introducing-circles-modal', () => {
  const ReactActual = jest.requireActual<typeof import('react')>('react');
  const { Pressable, Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    IntroducingCirclesModal: ({
      isVisible,
      setIsVisible,
    }: {
      isVisible: boolean;
      setIsVisible: (visible: boolean) => void;
    }) =>
      ReactActual.createElement(
        Pressable,
        { testID: 'introducing-modal', onPress: () => setIsVisible(!isVisible) },
        ReactActual.createElement(Text, null, `introducing modal visible: ${isVisible}`),
      ),
  };
});

// A function declaration so the hoisted jest.mock factories below can use it.
function mockStub(label: string) {
  return () => {
    const ReactActual = jest.requireActual<typeof import('react')>('react');
    const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
    return ReactActual.createElement(Text, null, label);
  };
}

jest.mock('@app/components/may-challenge', () => ({
  MayChallengeCard: mockStub('may challenge'),
}));
jest.mock('@app/components/june-challenge', () => ({
  JuneChallengeCard: mockStub('june challenge'),
}));
jest.mock('@app/screens/people-screen/circles/invite-friends-card', () => ({
  InviteFriendsCard: mockStub('invite friends card'),
}));
jest.mock('@app/screens/people-screen/circles/share-circles-card', () => ({
  ShareCircles: mockStub('share circles card'),
}));
jest.mock('@app/components/atomic/blink-icon', () => {
  const ReactActual = jest.requireActual<typeof import('react')>('react');
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    BlinkIcon: ({ name, size }: { name: string; size: number }) =>
      ReactActual.createElement(Text, null, `icon ${name} ${size}`),
  };
});
jest.mock('@app/components/backend-feature-gate', () => {
  const ReactActual = jest.requireActual<typeof import('react')>('react');
  const { Text, View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    BackendFeatureGate: ({
      featureName,
      icon,
      children,
    }: {
      featureName: string;
      icon: React.ReactNode;
      children: React.ReactNode;
    }) =>
      ReactActual.createElement(
        View,
        null,
        ReactActual.createElement(Text, null, `gate ${featureName}`),
        icon,
        children,
      ),
  };
});
jest.mock('@app/components/screen', () => {
  const ReactActual = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    Screen: ({ children }: { children: React.ReactNode }) =>
      ReactActual.createElement(View, null, children),
  };
});

loadLocale('en');

const welcomeProfile = (overrides: Record<string, number> = {}) => ({
  allTimePoints: 100,
  allTimeRank: 12,
  innerCircleAllTimeCount: 5,
  innerCircleThisMonthCount: 2,
  outerCircleAllTimeCount: 30,
  outerCircleThisMonthCount: 4,
  thisMonthPoints: 10,
  thisMonthRank: 3,
  ...overrides,
});

const circlesData = (profile: ReturnType<typeof welcomeProfile> | null) => ({
  me: {
    id: 'me',
    username: 'alice',
    defaultAccount: { id: 'acc', welcomeProfile: profile },
  },
});

const mockQuery = (data: unknown) =>
  mockUseCirclesQuery.mockReturnValue({ data, refetch: mockRefetch });

const renderScreen = async () =>
  render(
    <ThemeProvider theme={theme}>
      <TypesafeI18n locale="en">
        <CirclesDashboardScreen />
      </TypesafeI18n>
    </ThemeProvider>,
  );

const LONELY_TEXT = 'Your inner circle grows when you send a Blink user their first sats!';
const EXPLAINER_TEXT = "You're driving Bitcoin adoption with Blink, keep it up!";
const GROUP_EFFORT_TEXT =
  'Bitcoin adoption is a group effort.\nInvite a friend and send them sats to start building your circles.';

describe('CirclesDashboardScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCircleProps.length = 0;
    mockModeOverride = undefined;
    mockUseIsAuthed.mockReturnValue(true);
    mockRefetch.mockResolvedValue({});
    mockQuery(circlesData(welcomeProfile()));
  });

  it('wraps the dashboard in the backend feature gate for circles with the people icon', async () => {
    const { getByText } = await renderScreen();

    expect(getByText('gate Circles')).toBeTruthy();
    expect(getByText('icon people 64')).toBeTruthy();
  });

  it('queries circles cache-first and only when authenticated', async () => {
    await renderScreen();
    expect(mockUseCirclesQuery).toHaveBeenCalledWith({
      skip: false,
      fetchPolicy: 'cache-first',
    });

    mockUseIsAuthed.mockReturnValue(false);
    mockQuery(undefined);
    await renderScreen();
    expect(mockUseCirclesQuery).toHaveBeenLastCalledWith({
      skip: true,
      fetchPolicy: 'cache-first',
    });
  });

  it('shows both circles, the rank message, the logo and the share card when the user has welcomed people', async () => {
    const { getByText, queryByText } = await renderScreen();

    expect(getByText(EXPLAINER_TEXT)).toBeTruthy();
    expect(getByText('circle Inner Circle: 5')).toBeTruthy();
    expect(getByText('subtitle Inner Circle: [+ 2 this month; rank: #3]')).toBeTruthy();
    expect(getByText('circle Outer Circle: 30')).toBeTruthy();
    expect(getByText('subtitle Outer Circle: [+ 4 this month]')).toBeTruthy();
    expect(getByText("You're #3 this month and #12 all time!")).toBeTruthy();
    expect(getByText('light-logo-60')).toBeTruthy();
    expect(getByText('may challenge')).toBeTruthy();
    expect(getByText('june challenge')).toBeTruthy();
    expect(getByText('share circles card')).toBeTruthy();
    expect(getByText('introducing modal visible: false')).toBeTruthy();

    expect(queryByText(LONELY_TEXT)).toBeNull();
    expect(queryByText(GROUP_EFFORT_TEXT)).toBeNull();
    expect(queryByText('invite friends card')).toBeNull();
  });

  it('passes the circle configuration to both circles', async () => {
    await renderScreen();

    const inner = mockCircleProps.find((p) => p.heading === 'Inner Circle');
    const outer = mockCircleProps.find((p) => p.heading === 'Outer Circle');
    expect(inner).toMatchObject({
      value: 5,
      minValue: 1,
      maxValue: 180,
      description: 'people welcomed by you',
      subtitleGreen: true,
      bubble: true,
      countUpDuration: 1.8,
    });
    expect(outer).toMatchObject({
      value: 30,
      minValue: 1,
      maxValue: 180,
      description: 'people welcomed by your circle',
      subtitleGreen: true,
      bubble: true,
      countUpDuration: 1.8,
    });
  });

  it('leaves the circle subtitles empty when nothing happened this month', async () => {
    mockQuery(
      circlesData(welcomeProfile({ innerCircleThisMonthCount: 0, outerCircleThisMonthCount: 0 })),
    );

    const { getByText } = await renderScreen();

    expect(getByText('subtitle Inner Circle: []')).toBeTruthy();
    expect(getByText('subtitle Outer Circle: []')).toBeTruthy();
  });

  it('uses the dark logo in dark mode', async () => {
    mockModeOverride = 'dark';

    const { getByText, queryByText } = await renderScreen();

    expect(getByText('dark-logo-60')).toBeTruthy();
    expect(queryByText('light-logo-60')).toBeNull();
  });

  it.each([
    ['there is no data', undefined],
    ['me is null', { me: null }],
    ['there is no welcome profile', circlesData(null)],
    ['the inner circle is empty', circlesData(welcomeProfile({ innerCircleAllTimeCount: 0 }))],
  ])('shows the lonely state with the invite card when %s', async (_label, data) => {
    mockQuery(data);

    const { getByText, queryByText } = await renderScreen();

    expect(getByText(LONELY_TEXT)).toBeTruthy();
    expect(getByText(GROUP_EFFORT_TEXT)).toBeTruthy();
    expect(getByText('invite friends card')).toBeTruthy();
    expect(getByText('may challenge')).toBeTruthy();
    expect(getByText('june challenge')).toBeTruthy();

    expect(queryByText(EXPLAINER_TEXT)).toBeNull();
    expect(queryByText('share circles card')).toBeNull();
    expect(queryByText('light-logo-60')).toBeNull();
    expect(mockCircleProps).toHaveLength(0);
  });

  it('lets the introducing circles modal toggle its own visibility', async () => {
    const { getByText, getByTestId } = await renderScreen();

    await fireEvent.press(getByTestId('introducing-modal'));

    expect(getByText('introducing modal visible: true')).toBeTruthy();
  });

  it('refetches on pull to refresh, shows the spinner meanwhile, then resets both circles', async () => {
    let resolveRefetch: (value: unknown) => void = () => undefined;
    mockRefetch.mockReturnValue(
      new Promise((resolve) => {
        resolveRefetch = resolve;
      }),
    );
    await renderScreen();
    expect(refreshControl().props.refreshing).toBe(false);

    let refreshPromise: Promise<void> = Promise.resolve();
    await act(() => {
      refreshPromise = refreshControl().props.onRefresh();
    });

    expect(mockRefetch).toHaveBeenCalledTimes(1);
    expect(refreshControl().props.refreshing).toBe(true);
    expect(mockCircleReset).not.toHaveBeenCalled();

    await act(async () => {
      resolveRefetch({});
      await refreshPromise;
    });

    expect(refreshControl().props.refreshing).toBe(false);
    expect(mockCircleReset).toHaveBeenCalledTimes(2);
    expect(mockCircleReset).toHaveBeenCalledWith('Inner Circle');
    expect(mockCircleReset).toHaveBeenCalledWith('Outer Circle');
  });

  it('refreshes without resetting anything when no circles are shown', async () => {
    mockQuery(circlesData(null));
    await renderScreen();

    await act(async () => {
      await refreshControl().props.onRefresh();
    });

    expect(mockRefetch).toHaveBeenCalledTimes(1);
    expect(mockCircleReset).not.toHaveBeenCalled();
    expect(refreshControl().props.refreshing).toBe(false);
  });

  it('tints the refresh indicator with the accent colour', async () => {
    await renderScreen();

    const { colors, tintColor } = refreshControl().props;
    expect(tintColor).toBe(light.accent);
    expect(colors).toEqual([tintColor]);
  });
});
