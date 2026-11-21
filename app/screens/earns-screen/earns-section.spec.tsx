import type { Quiz } from '@app/graphql/generated';
import TypesafeI18n from '@app/i18n/i18n-react';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import { light } from '@app/rne-theme/colors';
import { fonts } from '@app/rne-theme/fonts';
import { MAX_FONT_SIZE_MULTIPLIER } from '@app/rne-theme/text-scaling';
import theme from '@app/rne-theme/theme';
import { EarnSection, earnSectionHeaderOptions } from '@app/screens/earns-screen/earns-section';
import { HeaderTitle } from '@react-navigation/elements';
import type { RouteProp } from '@react-navigation/native';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type React from 'react';
import { Alert, type AlertButton, StyleSheet } from 'react-native';
import type { TestInstance as ReactTestInstance } from 'test-renderer';

// Navigation is mocked, so the screen needs only the theme and translations.
const Providers = ({ children }: { children: React.ReactNode }) => (
  <ThemeProvider theme={theme}>
    <TypesafeI18n locale="en">{children}</TypesafeI18n>
  </ThemeProvider>
);

const mockNavigate = jest.fn();
const mockSetOptions = jest.fn();
const mockUseIsFocused = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, setOptions: mockSetOptions }),
  useIsFocused: () => mockUseIsFocused(),
}));

const mockCarouselProps = jest.fn();
jest.mock('react-native-reanimated-carousel', () => {
  const ReactNs = jest.requireActual<typeof import('react')>('react');
  const RNs = jest.requireActual<typeof import('react-native')>('react-native');
  const MockedCarousel = <T,>(props: {
    data: T[];
    renderItem: (info: { item: T; index: number }) => React.ReactNode;
  }) => {
    mockCarouselProps(props);
    return ReactNs.createElement(
      RNs.View,
      null,
      props.data.map((item, index) =>
        ReactNs.createElement(
          RNs.View,
          { key: index, testID: `card-${index}` },
          props.renderItem({ item, index }),
        ),
      ),
    );
  };
  return { Carousel: MockedCarousel };
});

jest.mock('@app/components/pagination', () => {
  const ReactNs = jest.requireActual<typeof import('react')>('react');
  const RNs = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    PaginationItem: ({ index, length }: { index: number; length: number }) =>
      ReactNs.createElement(RNs.Text, null, `dot ${index + 1}/${length}`),
  };
});

// The real gesture-handler Pressable still renders, inside a host element that
// carries the props the screen handed it (its style is a function of the
// pressed state, which never reaches the host output).
jest.mock('react-native-gesture-handler', () => {
  const ReactNs = jest.requireActual<typeof import('react')>('react');
  const actual = jest.requireActual('react-native-gesture-handler');
  const ActualPressable = actual.Pressable as React.ComponentType<Record<string, unknown>>;
  return {
    ...actual,
    Pressable: (props: Record<string, unknown>) =>
      ReactNs.createElement(
        'PressableProbe',
        { testID: 'gh-pressable', pressableProps: props },
        ReactNs.createElement(ActualPressable, props),
      ),
  };
});

const mockUseSharedValue = jest.fn();
jest.mock('react-native-reanimated', () => {
  const actual = jest.requireActual('react-native-reanimated');
  return {
    ...actual,
    useSharedValue: (initial: number) => mockUseSharedValue(initial),
  };
});

jest.mock('@app/screens/earns-screen/earn-svg-factory', () => ({
  SVGs: ({ name, width }: { name: string; width: number }) => {
    const RNs = jest.requireActual<typeof import('react-native')>('react-native');
    const ReactNs = jest.requireActual<typeof import('react')>('react');
    return ReactNs.createElement(RNs.Text, null, `svg ${name} ${width}`);
  },
}));

const mockUseQuizServer = jest.fn();
jest.mock('@app/screens/earns-map-screen/use-quiz-server', () => ({
  useQuizServer: () => mockUseQuizServer(),
}));

const mockUseIsSelfCustodialAccount = jest.fn();
jest.mock('@app/hooks/use-is-self-custodial-account', () => ({
  useIsSelfCustodialAccount: () => mockUseIsSelfCustodialAccount(),
}));

const mockUseLevel = jest.fn();
jest.mock('@app/graphql/level-context', () => ({
  ...jest.requireActual('@app/graphql/level-context'),
  useLevel: () => mockUseLevel(),
}));

const introIds = ['whatIsBitcoin', 'sat', 'whereBitcoinExist', 'whoControlsBitcoin', 'copyBitcoin'];

const quizzes = (completedCount: number, amount = 3): Quiz[] =>
  introIds.map((id, index) => ({
    __typename: 'Quiz',
    id,
    amount,
    completed: index < completedCount,
    notBefore: undefined,
  }));

const buildRoute = (
  params: RootStackParamList['earnsSection'],
): RouteProp<RootStackParamList, 'earnsSection'> => ({
  key: 'earnsSection',
  name: 'earnsSection',
  params,
});

const renderSection = async (isAvailable: boolean) =>
  render(
    <Providers>
      <EarnSection route={buildRoute({ section: 'bitcoinWhatIsIt', isAvailable })} />
    </Providers>,
  );

const lastCarouselProps = () =>
  mockCarouselProps.mock.calls[mockCarouselProps.mock.calls.length - 1][0];

// The one pressable below the node whose style is a function of its pressed state.
const findStyleFunctionOwner = (node: ReactTestInstance) => {
  const owners = node.queryAll(
    (child) =>
      child.props.testID === 'gh-pressable' &&
      typeof child.props.pressableProps.style === 'function',
  );
  if (owners.length !== 1) throw new Error(`expected one pressable, found ${owners.length}`);
  return { props: owners[0].props.pressableProps };
};

describe('EarnSection', () => {
  let LL: ReturnType<typeof i18nObject>;

  beforeEach(() => {
    jest.clearAllMocks();
    loadLocale('en');
    LL = i18nObject('en');
    mockUseIsFocused.mockReturnValue(true);
    mockUseIsSelfCustodialAccount.mockReturnValue(false);
    mockUseLevel.mockReturnValue({ isAtLeastLevelOne: true });
    mockUseQuizServer.mockReturnValue({ quizServerData: quizzes(2) });
    mockUseSharedValue.mockImplementation(
      jest.requireActual('react-native-reanimated').useSharedValue,
    );
  });

  it('titles the screen after the section', async () => {
    await renderSection(true);

    expect(mockSetOptions).toHaveBeenCalledWith({
      title: LL.EarnScreen.earnSections.bitcoinWhatIsIt.title(),
    });
  });

  it('shows every question of the section, opening on the first one not completed', async () => {
    await renderSection(true);

    const props = lastCarouselProps();
    expect(props.data.map(({ id }: { id: string }) => id)).toEqual(introIds);
    expect(props.defaultIndex).toBe(2);
    expect(props.loop).toBe(false);
    expect(props.layout.type).toBe('parallax');
    expect(props.style).toEqual({ width: 750 });
    expect(screen.getByText('svg sat 750')).toBeTruthy();
    expect(
      screen.getByText(LL.EarnScreen.earnSections.bitcoinWhatIsIt.questions.sat.title()),
    ).toBeTruthy();
  });

  it('enables completed questions and the next one, and locks the rest behind it', async () => {
    await renderSection(true);

    const cards: { id: string; enabled: boolean; nonEnabledMessage: string }[] =
      lastCarouselProps().data;
    const nextTitle =
      LL.EarnScreen.earnSections.bitcoinWhatIsIt.questions.whereBitcoinExist.title();
    expect(cards.map(({ enabled }) => enabled)).toEqual([true, true, true, false, false]);
    expect(cards.map(({ nonEnabledMessage }) => nonEnabledMessage)).toEqual([
      '',
      '',
      '',
      nextTitle,
      nextTitle,
    ]);
    expect(screen.getAllByText(LL.EarnScreen.unlockQuestion())).toHaveLength(2);
    expect(screen.getAllByText(nextTitle)).toHaveLength(3);
  });

  it('labels the buttons with the sats earned and to earn when rewards are available', async () => {
    await renderSection(true);

    expect(screen.getAllByText(LL.EarnScreen.satsEarned({ formattedNumber: 3 }))).toHaveLength(2);
    expect(screen.getAllByText(LL.EarnScreen.earnSats({ formattedNumber: 3 }))).toHaveLength(3);
  });

  it('labels the buttons correct and continue when rewards are not available', async () => {
    await renderSection(false);

    expect(screen.getAllByText(LL.common.correct())).toHaveLength(2);
    expect(screen.getAllByText(LL.common.continue())).toHaveLength(3);
    expect(screen.queryByText(LL.EarnScreen.earnSats({ formattedNumber: 3 }))).toBeNull();
  });

  it('draws a pagination dot per question', async () => {
    await renderSection(true);

    expect(screen.getByText('dot 1/5')).toBeTruthy();
    expect(screen.getByText('dot 5/5')).toBeTruthy();
  });

  it('hides the pagination without a progress value', async () => {
    mockUseSharedValue.mockReturnValue(null);

    await renderSection(true);

    expect(screen.queryByText('dot 1/5')).toBeNull();
  });

  it('opens a quiz from its button for an account at level one', async () => {
    await renderSection(true);

    await fireEvent.press(screen.getAllByText(LL.EarnScreen.earnSats({ formattedNumber: 3 }))[0]);

    expect(mockNavigate).toHaveBeenCalledWith('earnsQuiz', {
      id: 'whereBitcoinExist',
      isAvailable: true,
    });
  });

  it('opens a quiz from its illustration, dimming it while pressed', async () => {
    await renderSection(true);

    const card = screen.getByTestId('card-0');
    const pressable = findStyleFunctionOwner(card);
    expect(StyleSheet.flatten(pressable.props.style({ pressed: true }))).toEqual({
      opacity: 0.9,
    });
    expect(pressable.props.style({ pressed: false })).toBe(false);
    expect(pressable.props.disabled).toBe(false);

    await fireEvent.press(screen.getByText('svg whatIsBitcoin 750'));

    expect(mockNavigate).toHaveBeenCalledWith('earnsQuiz', {
      id: 'whatIsBitcoin',
      isAvailable: true,
    });
  });

  it('lets a self-custodial account below level one straight into the quiz', async () => {
    mockUseIsSelfCustodialAccount.mockReturnValue(true);
    mockUseLevel.mockReturnValue({ isAtLeastLevelOne: false });
    const alertSpy = jest.spyOn(Alert, 'alert');
    await renderSection(false);

    await fireEvent.press(screen.getAllByText(LL.common.continue())[0]);

    expect(alertSpy).not.toHaveBeenCalled();
    expect(mockNavigate).toHaveBeenCalledWith('earnsQuiz', {
      id: 'whereBitcoinExist',
      isAvailable: false,
    });
    alertSpy.mockRestore();
  });

  describe('for a custodial account below level one', () => {
    let alertSpy: jest.SpyInstance;

    beforeEach(() => {
      mockUseLevel.mockReturnValue({ isAtLeastLevelOne: false });
      alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    });

    afterEach(() => {
      alertSpy.mockRestore();
    });

    const pressFirstEarnButton = async (): Promise<AlertButton[]> => {
      await renderSection(true);
      await fireEvent.press(screen.getAllByText(LL.EarnScreen.earnSats({ formattedNumber: 3 }))[0]);
      expect(alertSpy).toHaveBeenCalledTimes(1);
      return alertSpy.mock.calls[0][2];
    };

    it('asks to register a phone number instead of opening the quiz', async () => {
      const buttons = await pressFirstEarnButton();

      expect(alertSpy).toHaveBeenCalledWith(
        LL.EarnScreen.registerTitle(),
        LL.EarnScreen.registerContent(),
        expect.any(Array),
      );
      expect(buttons.map(({ text, style }) => [text, style])).toEqual([
        [LL.common.cancel(), 'cancel'],
        ['OK', undefined],
      ]);
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('only logs when the user cancels', async () => {
      const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
      const buttons = await pressFirstEarnButton();

      buttons[0].onPress?.();

      expect(logSpy).toHaveBeenCalledWith('Cancel Pressed');
      expect(mockNavigate).not.toHaveBeenCalled();
      logSpy.mockRestore();
    });

    it('starts the phone flow when the user accepts', async () => {
      const buttons = await pressFirstEarnButton();

      buttons[1].onPress?.();

      expect(mockNavigate).toHaveBeenCalledWith('acceptTermsAndConditions', {
        flow: 'phone',
      });
    });
  });

  describe('when every question is completed', () => {
    it('opens on the first question and does not announce the section again', async () => {
      mockUseQuizServer.mockReturnValue({ quizServerData: quizzes(5) });

      await renderSection(true);

      expect(lastCarouselProps().defaultIndex).toBe(0);
      expect(screen.queryByText(LL.EarnScreen.unlockQuestion())).toBeNull();
      expect(mockNavigate).not.toHaveBeenCalledWith('sectionCompleted', expect.anything());
    });

    it('announces the section as completed once the last question is answered', async () => {
      mockUseQuizServer.mockReturnValue({ quizServerData: quizzes(4) });
      const view = await renderSection(true);
      expect(mockNavigate).not.toHaveBeenCalled();

      mockUseQuizServer.mockReturnValue({ quizServerData: quizzes(5) });
      await view.rerender(
        <Providers>
          <EarnSection route={buildRoute({ section: 'bitcoinWhatIsIt', isAvailable: true })} />
        </Providers>,
      );

      expect(mockNavigate).toHaveBeenCalledWith('sectionCompleted', {
        amount: 15,
        sectionTitle: LL.EarnScreen.earnSections.bitcoinWhatIsIt.title(),
        isAvailable: true,
      });
    });

    it('waits until the screen is focused to announce it', async () => {
      mockUseQuizServer.mockReturnValue({ quizServerData: quizzes(4) });
      const view = await renderSection(false);

      mockUseIsFocused.mockReturnValue(false);
      mockUseQuizServer.mockReturnValue({ quizServerData: quizzes(5) });
      await view.rerender(
        <Providers>
          <EarnSection route={buildRoute({ section: 'bitcoinWhatIsIt', isAvailable: false })} />
        </Providers>,
      );

      expect(mockNavigate).not.toHaveBeenCalled();
    });
  });
});

describe('earnSectionHeaderOptions', () => {
  it('heads the section in white on its fixed blue, which never inverts', () => {
    const options = earnSectionHeaderOptions(light);
    expect(options).toEqual({
      headerStyle: { backgroundColor: light.staticBlue },
      headerTintColor: light.staticWhite,
      headerTitle: expect.any(Function),
    });

    // The library's own title in bold 18, capped at the text-size ceiling.
    const title = options.headerTitle({ children: 'Bitcoin', tintColor: light.staticWhite });
    expect(title.type).toBe(HeaderTitle);
    expect(title.props).toEqual({
      children: 'Bitcoin',
      tintColor: light.staticWhite,
      maxFontSizeMultiplier: MAX_FONT_SIZE_MULTIPLIER,
      style: { fontFamily: fonts.bold, fontSize: 18 },
    });
  });
});
