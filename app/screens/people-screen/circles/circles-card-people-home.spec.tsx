import { getcBackValue } from '@app/components/circle';
import TypesafeI18n from '@app/i18n/i18n-react';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import theme from '@app/rne-theme/theme';
import { CirclesCardPeopleHome } from '@app/screens/people-screen/circles/circles-card-people-home';
import { ThemeProvider } from '@rn-vui/themed';
import { act, fireEvent, render } from '@testing-library/react-native';
import type React from 'react';
import { StyleSheet } from 'react-native';

const mockNavigate = jest.fn();
const mockRefetch = jest.fn();
const mockUseCirclesQuery = jest.fn();
const mockReset = jest.fn();

type CountUpOptions = {
  isCounting: boolean;
  start: number;
  end: number;
  duration: number;
  onComplete: () => void;
};
const mockCountUpCalls: CountUpOptions[] = [];

jest.mock('use-count-up', () => ({
  useCountUp: (options: CountUpOptions) => {
    mockCountUpCalls.push(options);
    // Report the animation as finished so the rendered number is the target.
    return { value: options.end, reset: mockReset };
  },
}));

jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useCirclesQuery: (...args: unknown[]) => mockUseCirclesQuery(...args),
}));

jest.mock('@react-navigation/native', () => {
  const ReactActual = jest.requireActual<typeof React>('react');
  return {
    ...jest.requireActual('@react-navigation/native'),
    useNavigation: () => ({ navigate: mockNavigate }),
    useFocusEffect: (effect: () => void) => ReactActual.useEffect(effect, [effect]),
  };
});

loadLocale('en');

const circlesData = (innerCircleAllTimeCount: number | null) => ({
  me: {
    defaultAccount: {
      welcomeProfile: innerCircleAllTimeCount === null ? null : { innerCircleAllTimeCount },
    },
  },
});

const renderCard = async () =>
  render(
    <ThemeProvider theme={theme}>
      <TypesafeI18n locale="en">
        <CirclesCardPeopleHome />
      </TypesafeI18n>
    </ThemeProvider>,
  );

const lastCountUp = () => mockCountUpCalls[mockCountUpCalls.length - 1];

describe('CirclesCardPeopleHome', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCountUpCalls.length = 0;
    mockUseCirclesQuery.mockReturnValue({
      data: circlesData(3),
      loading: false,
      refetch: mockRefetch,
    });
  });

  it('queries circles with cache-and-network and refetches on focus', async () => {
    await renderCard();

    expect(mockUseCirclesQuery).toHaveBeenCalledWith({ fetchPolicy: 'cache-and-network' });
    expect(mockRefetch).toHaveBeenCalledTimes(1);
  });

  it('renders the title, explainer, welcomed count and call to action', async () => {
    const { getByText, queryByText } = await renderCard();

    expect(getByText('Blink Circles')).toBeTruthy();
    expect(
      getByText(
        'Welcome someone to Blink by sending them their first sats! Your circles will grow with each welcome.',
      ),
    ).toBeTruthy();
    expect(getByText('3')).toBeTruthy();
    expect(getByText('people welcomed by you')).toBeTruthy();
    expect(getByText('View My Circles')).toBeTruthy();
    expect(queryByText('Fetching latest circles')).toBeNull();
  });

  it('shows the fetching indicator while loading', async () => {
    mockUseCirclesQuery.mockReturnValue({
      data: circlesData(3),
      loading: true,
      refetch: mockRefetch,
    });

    const { getByText } = await renderCard();

    expect(getByText('Fetching latest circles')).toBeTruthy();
  });

  it('uses the smaller p2 explainer text when the user has welcomed someone', async () => {
    const { getByText } = await renderCard();

    expect(StyleSheet.flatten(getByText(/Welcome someone to Blink/).props.style)).toMatchObject({
      fontSize: 16,
    });
  });

  it('uses the larger p1 explainer text when the user has welcomed nobody', async () => {
    mockUseCirclesQuery.mockReturnValue({
      data: circlesData(0),
      loading: false,
      refetch: mockRefetch,
    });

    const { getByText } = await renderCard();

    expect(StyleSheet.flatten(getByText(/Welcome someone to Blink/).props.style)).toMatchObject({
      fontSize: 18,
    });
    expect(getByText('0')).toBeTruthy();
  });

  it.each([
    ['there is no data yet', undefined],
    ['me is null', { me: null }],
    ['there is no welcome profile', circlesData(null)],
  ])('counts zero people when %s', async (_label, data) => {
    mockUseCirclesQuery.mockReturnValue({ data, loading: false, refetch: mockRefetch });

    const { getByText } = await renderCard();

    expect(getByText('0')).toBeTruthy();
    expect(lastCountUp()).toMatchObject({
      isCounting: true,
      start: 0,
      end: 0,
      duration: 1.2,
    });
  });

  it('sizes the backdrop circle from the counted value', async () => {
    const { toJSON } = await renderCard();

    const expected = getcBackValue(3, 1, 100, 250, 360);
    const findBackdrop = (node: ReturnType<typeof toJSON>): object | undefined => {
      if (!node || Array.isArray(node)) return undefined;
      const style = StyleSheet.flatten(node.props.style);
      if (style?.position === 'absolute' && style?.width === expected) return style;
      for (const child of node.children ?? []) {
        if (typeof child !== 'string') {
          const found = findBackdrop(child);
          if (found) return found;
        }
      }
      return undefined;
    };

    expect(findBackdrop(toJSON())).toMatchObject({
      height: expected,
      width: expected,
      borderRadius: expected / 2,
      right: -150,
      bottom: -150,
    });
  });

  it('opens the circles dashboard from the call to action', async () => {
    const { getByText } = await renderCard();

    await fireEvent.press(getByText('View My Circles'));

    expect(mockNavigate).toHaveBeenCalledWith('circlesDashboard');
  });

  it('opens the circles dashboard when the card is released', async () => {
    const { getByText } = await renderCard();

    await fireEvent(getByText('Blink Circles'), 'pressOut');

    expect(mockNavigate).toHaveBeenCalledWith('circlesDashboard');
  });

  it('restarts the count-up from the previous value when the count changes', async () => {
    const { rerender, getByText } = await renderCard();
    expect(mockReset).not.toHaveBeenCalled();

    mockUseCirclesQuery.mockReturnValue({
      data: circlesData(7),
      loading: false,
      refetch: mockRefetch,
    });
    await rerender(
      <ThemeProvider theme={theme}>
        <TypesafeI18n locale="en">
          <CirclesCardPeopleHome />
        </TypesafeI18n>
      </ThemeProvider>,
    );

    expect(lastCountUp()).toMatchObject({ start: 3, end: 7 });
    expect(mockReset).toHaveBeenCalledTimes(1);
    expect(getByText('7')).toBeTruthy();

    await act(() => {
      lastCountUp().onComplete();
    });

    expect(lastCountUp()).toMatchObject({ start: 7, end: 7 });
    expect(mockReset).toHaveBeenCalledTimes(1);
  });
});
