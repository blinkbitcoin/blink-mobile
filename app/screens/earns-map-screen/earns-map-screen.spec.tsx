import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { EarnMapScreen } from '@app/screens/earns-map-screen';
import { useQuizServer } from '@app/screens/earns-map-screen/use-quiz-server';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { ContextForScreen } from '../../../__tests__/screens/helper';

const mockNavigate = jest.fn();
// The modal's close runs a real 300 ms animation, which a loaded parallel run can
// stretch past the waitFor timeout; this spec tests the screen, not the animation.
jest.mock('react-native-modal', () => jest.requireActual('@mocks/react-native-modal-mock'));

jest.mock('@react-navigation/native', () => {
  const actual = jest.requireActual('@react-navigation/native');
  return {
    ...actual,
    useNavigation: () => ({
      ...actual.useNavigation?.(),
      navigate: mockNavigate,
    }),
  };
});
jest.mock('@app/screens/earns-map-screen/use-quiz-server', () => ({
  useQuizServer: jest.fn(),
}));
// SafeAreaView stands in as a host element carrying the props Screen hands it,
// since the native host only receives the edges already converted to a mode map.
jest.mock('react-native-safe-area-context', () => {
  const actual = jest.requireActual('react-native-safe-area-context');
  const ReactNs = jest.requireActual<typeof import('react')>('react');
  return {
    ...actual,
    SafeAreaView: (props: Record<string, unknown>) => ReactNs.createElement('SafeAreaView', props),
  };
});
// The real modal unmounts its body only once the closing animation ends, which a
// loaded CI runner can push past the waitFor timeout.
jest.mock('react-native-modal', () => jest.requireActual('@mocks/react-native-modal-mock'));
describe('EarnMapScreen', () => {
  const mockedUseQuizServer = useQuizServer as jest.MockedFunction<typeof useQuizServer>;
  let LL: ReturnType<typeof i18nObject>;
  beforeEach(() => {
    loadLocale('en');
    LL = i18nObject('en');
    mockNavigate.mockClear();
  });
  it('excludes the bottom safe-area edge on the loading screen', async () => {
    mockedUseQuizServer.mockReturnValue({
      loading: true,
      earnedSats: 0,
      quizServerData: [],
    });
    const { container } = await render(
      <ContextForScreen>
        <EarnMapScreen />
      </ContextForScreen>,
    );

    const edges = container
      .queryAll((node) => node.type === 'SafeAreaView')
      .map((view) => view.props.edges);
    expect(edges).toContainEqual(['left', 'right']);
  });
  it('closes the one-section-per-day modal when continuing without rewards', async () => {
    const futureSeconds = Math.floor(Date.now() / 1000) + 3600;
    mockedUseQuizServer.mockReturnValue({
      loading: false,
      earnedSats: 5,
      quizServerData: [
        {
          __typename: 'Quiz',
          id: 'whatIsBitcoin',
          amount: 1,
          completed: true,
          notBefore: undefined,
        },
        {
          __typename: 'Quiz',
          id: 'sat',
          amount: 1,
          completed: true,
          notBefore: undefined,
        },
        {
          __typename: 'Quiz',
          id: 'whereBitcoinExist',
          amount: 1,
          completed: true,
          notBefore: undefined,
        },
        {
          __typename: 'Quiz',
          id: 'whoControlsBitcoin',
          amount: 1,
          completed: true,
          notBefore: undefined,
        },
        {
          __typename: 'Quiz',
          id: 'copyBitcoin',
          amount: 1,
          completed: true,
          notBefore: undefined,
        },
        {
          __typename: 'Quiz',
          id: 'moneySocialAgreement',
          amount: 1,
          completed: false,
          notBefore: undefined,
        },
        {
          __typename: 'Quiz',
          id: 'coincidenceOfWants',
          amount: 1,
          completed: false,
          notBefore: undefined,
        },
        {
          __typename: 'Quiz',
          id: 'moneyEvolution',
          amount: 1,
          completed: false,
          notBefore: undefined,
        },
        {
          __typename: 'Quiz',
          id: 'whyStonesShellGold',
          amount: 1,
          completed: false,
          notBefore: undefined,
        },
        {
          __typename: 'Quiz',
          id: 'moneyIsImportant',
          amount: 1,
          completed: false,
          notBefore: undefined,
        },
        {
          __typename: 'Quiz',
          id: 'moneyImportantGovernement',
          amount: 1,
          completed: false,
          notBefore: futureSeconds,
        },
      ],
    });
    await render(
      <ContextForScreen>
        <EarnMapScreen />
      </ContextForScreen>,
    );
    const sectionTitle = LL.EarnScreen.earnSections.WhatIsMoney.title();
    const oneSectionTitle = LL.EarnScreen.customMessages.oneSectionADay.title();
    await waitFor(() => {
      expect(screen.getByText(sectionTitle)).toBeTruthy();
    });
    const sectionTitleNode = screen.getByText(sectionTitle);
    // The press bubbles from the title up to the section's onPress handler
    await fireEvent.press(sectionTitleNode);
    await waitFor(() => {
      expect(screen.getByText(oneSectionTitle)).toBeTruthy();
    });
    await fireEvent.press(screen.getByText(LL.EarnScreen.continueNoRewards()));
    await waitFor(() => {
      expect(screen.queryByText(oneSectionTitle)).toBeNull();
    });
    expect(mockNavigate).toHaveBeenCalledWith('earnsSection', {
      section: 'WhatIsMoney',
      isAvailable: false,
    });
  });
});
