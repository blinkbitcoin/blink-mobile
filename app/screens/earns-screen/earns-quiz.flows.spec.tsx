import type { Quiz } from '@app/graphql/generated';
import TypesafeI18n from '@app/i18n/i18n-react';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import { light } from '@app/rne-theme/colors';
import theme from '@app/rne-theme/theme';
import { EarnQuiz } from '@app/screens/earns-screen/earns-quiz';
import { errorCodeAlertAlreadyShown } from '@app/screens/earns-screen/helpers';
import { toastShow } from '@app/utils/toast';
import type { RouteProp } from '@react-navigation/native';
import { ThemeProvider } from '@rn-vui/themed';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type React from 'react';
import { StyleSheet } from 'react-native';
import type { TestInstance as ReactTestInstance } from 'test-renderer';

const mockGoBack = jest.fn();
const mockPopTo = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ goBack: mockGoBack, popTo: mockPopTo }),
}));

type QuizModalProps = {
  isVisible: boolean;
  swipeDirection: string[];
  onSwipeComplete: () => void;
  propagateSwipe?: boolean;
  children: React.ReactNode;
};
const mockQuizModalProps = jest.fn();
jest.mock('react-native-modal', () => {
  const MockedModal = (props: QuizModalProps) => {
    if (props.propagateSwipe) mockQuizModalProps(props);
    return props.isVisible ? props.children : null;
  };
  return MockedModal;
});

const mockCustomModalProps = jest.fn();
jest.mock('@app/components/custom-modal/custom-modal', () => {
  const Actual = jest.requireActual('@app/components/custom-modal/custom-modal').default;
  const Recorded = (props: { title: string }) => {
    mockCustomModalProps(props);
    return <Actual {...props} />;
  };
  return { __esModule: true, default: Recorded };
});

jest.mock('@app/components/atomic/blink-icon', () => ({
  BlinkIcon: ({ name }: { name: string }) => {
    const RNs = jest.requireActual<typeof import('react-native')>('react-native');
    return <RNs.View testID={`blink-icon-${name}`} />;
  },
}));

jest.mock('@app/screens/earns-screen/earn-svg-factory', () => ({
  SVGs: ({ name, theme }: { name: string; theme?: string }) => {
    const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
    return <Text>{`svg ${name} ${theme}`}</Text>;
  },
}));

const mockGetQuizQuestionsContent = jest.fn();
jest.mock('@app/screens/earns-screen/helpers', () => {
  const actual = jest.requireActual('@app/screens/earns-screen/helpers');
  return {
    ...actual,
    getQuizQuestionsContent: (...args: unknown[]) => mockGetQuizQuestionsContent(...args),
  };
});

const mockShuffle = jest.fn();
jest.mock('@app/utils/helper', () => ({
  ...jest.requireActual('@app/utils/helper'),
  shuffle: (array: unknown[]) => mockShuffle(array),
}));

const mockSleep = jest.fn();
jest.mock('@app/utils/sleep', () => ({
  sleep: (ms: number) => mockSleep(ms),
}));

jest.mock('@app/utils/toast', () => ({ toastShow: jest.fn() }));

const mockQuizClaim = jest.fn();
const mockClaimLoading = jest.fn();
jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useQuizClaimMutation: () => [mockQuizClaim, { loading: mockClaimLoading() }],
}));

const mockUseQuizServer = jest.fn();
jest.mock('@app/screens/earns-map-screen/use-quiz-server', () => ({
  useQuizServer: () => mockUseQuizServer(),
}));

const mockUseIsSelfCustodialAccount = jest.fn();
jest.mock('@app/hooks/use-is-self-custodial-account', () => ({
  useIsSelfCustodialAccount: () => mockUseIsSelfCustodialAccount(),
}));

const mockMarkQuizCompleted = jest.fn();
jest.mock('@app/hooks/use-quiz-completions', () => ({
  useQuizCompletions: () => ({
    completedQuizIds: [],
    markQuizCompleted: mockMarkQuizCompleted,
  }),
}));

loadLocale('en');
const LL = i18nObject('en');
const quizId = 'sat';
const strings = LL.EarnScreen.earnSections.bitcoinWhatIsIt.questions.sat;
const answers = [strings.answers[0](), strings.answers[1](), strings.answers[2]()];
const feedback = [strings.feedback[0](), strings.feedback[1](), strings.feedback[2]()];

const serverQuiz = (overrides: Partial<Quiz> = {}): Quiz => ({
  __typename: 'Quiz',
  id: quizId,
  amount: 2,
  completed: false,
  notBefore: undefined,
  ...overrides,
});

const claimResult = (errors: { code?: string | null; message: string }[]) => ({
  data: { quizClaim: { errors, quizzes: [] } },
});

const buildRoute = (
  params: RootStackParamList['earnsQuiz'],
): RouteProp<RootStackParamList, 'earnsQuiz'> => ({
  key: 'earnsQuiz',
  name: 'earnsQuiz',
  params,
});

const renderQuiz = async ({ id = quizId, isAvailable = true } = {}) =>
  render(
    <ThemeProvider theme={theme}>
      <TypesafeI18n locale="en">
        <EarnQuiz route={buildRoute({ id, isAvailable })} />
      </TypesafeI18n>
    </ThemeProvider>,
  );

const lastQuizModalProps = (): QuizModalProps =>
  mockQuizModalProps.mock.calls[mockQuizModalProps.mock.calls.length - 1][0];

const lastCustomModalProps = () =>
  mockCustomModalProps.mock.calls[mockCustomModalProps.mock.calls.length - 1][0];

const openQuiz = async (label: string) => {
  await act(async () => {
    await fireEvent.press(screen.getByText(label));
  });
};

const answer = async (index: number) => {
  await act(async () => {
    await fireEvent.press(screen.getByText(answers[index]));
  });
};

// A touchable renders as a host view that answers the responder system; the onPress it was
// given stays on the touchable itself.
const isTouchableHost = (node: ReactTestInstance) =>
  typeof node.props.onResponderRelease === 'function';

// The texts of each answer row (its letter and its answer), in the order shown.
const answerRows = () =>
  screen.getAllByText(/^[ABC]$/).map((letter) => {
    let row: ReactTestInstance | null = letter;
    while (row && !isTouchableHost(row)) row = row.parent;
    return (
      row?.queryAll((node) => node.type === 'Text' && typeof node.props.children === 'string') ?? []
    ).map((node) => node.props.children as string);
  });

type ContentSection = { content: { id: string }[] };

// The real quiz content, with the given changes made to one card.
const contentWithCardChanged = (id: string, changes: object) => (args: unknown) =>
  jest
    .requireActual('@app/screens/earns-screen/helpers')
    .getQuizQuestionsContent(args)
    .map((section: ContentSection) => ({
      ...section,
      content: section.content.map((card) => (card.id === id ? { ...card, ...changes } : card)),
    }));

// The first pressable without any text is the backdrop above the quiz sheet.
const sheetBackdrop = () =>
  screen.container.queryAll(
    (node) =>
      isTouchableHost(node) &&
      !node.queryAll((child) => typeof child.props.children === 'string').length,
  )[0];

// The coloured circle holding the answer letter.
const letterBadgeColor = (letter: string) => {
  let node: ReactTestInstance | null = screen.getByText(letter).parent;
  while (node && node.type !== 'View') node = node.parent;
  return StyleSheet.flatten(node?.props.style).backgroundColor;
};

describe('EarnQuiz flows', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetQuizQuestionsContent.mockImplementation(
      jest.requireActual('@app/screens/earns-screen/helpers').getQuizQuestionsContent,
    );
    mockShuffle.mockImplementation((array: unknown[]) => array);
    mockSleep.mockResolvedValue(undefined);
    mockClaimLoading.mockReturnValue(false);
    mockQuizClaim.mockResolvedValue(claimResult([]));
    mockUseQuizServer.mockReturnValue({ quizServerData: [serverQuiz()] });
    mockUseIsSelfCustodialAccount.mockReturnValue(false);
  });

  describe('lesson', () => {
    it('shows the dark illustration, title and text with an earn button', async () => {
      await renderQuiz();

      expect(screen.getByText('svg sat dark')).toBeTruthy();
      expect(screen.getByText(strings.title())).toBeTruthy();
      expect(screen.getByText(strings.text())).toBeTruthy();
      expect(screen.getByText(LL.EarnScreen.earnSats({ formattedNumber: 2 }))).toBeTruthy();
      expect(lastQuizModalProps().isVisible).toBe(false);
      expect(lastQuizModalProps().swipeDirection).toEqual(['up']);
    });

    it('offers to continue when rewards are not available', async () => {
      await renderQuiz({ isAvailable: false });

      expect(screen.getByText(LL.common.continue())).toBeTruthy();
      expect(screen.queryByText(LL.EarnScreen.earnSats({ formattedNumber: 2 }))).toBeNull();
    });

    it('shows the reward earned and a review button once completed', async () => {
      mockUseQuizServer.mockReturnValue({
        quizServerData: [serverQuiz({ completed: true })],
      });
      await renderQuiz();

      expect(screen.getByText(LL.EarnScreen.quizComplete({ formattedNumber: 2 }))).toBeTruthy();

      await openQuiz(LL.EarnScreen.reviewQuiz());
      await answer(0);

      expect(screen.getByText(feedback[0])).toBeTruthy();
      expect(mockQuizClaim).not.toHaveBeenCalled();
    });

    it('says the lesson is completed when rewards are not available', async () => {
      mockUseQuizServer.mockReturnValue({
        quizServerData: [serverQuiz({ completed: true })],
      });
      await renderQuiz({ isAvailable: false });

      expect(screen.getByText(LL.EarnScreen.sectionsCompleted())).toBeTruthy();
      expect(screen.getByText(LL.EarnScreen.reviewQuiz())).toBeTruthy();
    });

    it('throws for a quiz id that has no content', async () => {
      const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

      await expect(renderQuiz({ id: 'noSuchQuiz' })).rejects.toThrow('card not found');
      errorSpy.mockRestore();
    });

    it('goes back from the close cross without waiting when the quiz is closed', async () => {
      await renderQuiz();

      await act(async () => {
        await fireEvent.press(screen.getByTestId('blink-icon-close'));
      });

      expect(mockGoBack).toHaveBeenCalledTimes(1);
      expect(mockSleep).not.toHaveBeenCalled();
    });
  });

  describe('quiz sheet', () => {
    it('labels the shuffled answers A to C in the order shown', async () => {
      mockShuffle.mockImplementation(() => [2, 0, 1]);
      await renderQuiz();
      await openQuiz(LL.EarnScreen.earnSats({ formattedNumber: 2 }));

      expect(mockShuffle).toHaveBeenCalledWith([0, 1, 2]);
      expect(answerRows()).toEqual([
        ['A', answers[2]],
        ['B', answers[0]],
        ['C', answers[1]],
      ]);
    });

    it('falls back to the title when the question text is missing', async () => {
      mockGetQuizQuestionsContent.mockImplementation(
        contentWithCardChanged(quizId, { title: 'Mocked title', question: undefined }),
      );
      await renderQuiz();
      await openQuiz(LL.EarnScreen.earnSats({ formattedNumber: 2 }));

      // The lesson title plus the sheet heading.
      expect(screen.getAllByText('Mocked title')).toHaveLength(2);
    });

    it('marks a wrong answer red with its feedback and does not claim', async () => {
      await renderQuiz();
      await openQuiz(LL.EarnScreen.earnSats({ formattedNumber: 2 }));

      expect(lastQuizModalProps().swipeDirection).toEqual(['down']);
      expect(letterBadgeColor('B')).toBe(light._lightBlue);

      await answer(1);

      expect(letterBadgeColor('B')).toBe(light.error);
      expect(screen.getByText(feedback[1])).toBeTruthy();
      expect(screen.queryByText(LL.EarnScreen.keepDigging())).toBeNull();
      expect(mockQuizClaim).not.toHaveBeenCalled();
    });

    it('marks the right answer green, shows only its feedback and claims the reward', async () => {
      await renderQuiz();
      await openQuiz(LL.EarnScreen.earnSats({ formattedNumber: 2 }));
      await answer(2);
      await answer(0);

      expect(letterBadgeColor('A')).toBe(light.staticSuccess);
      expect(letterBadgeColor('C')).toBe(light.error);
      expect(screen.getByText(feedback[0])).toBeTruthy();
      expect(screen.queryByText(feedback[2])).toBeNull();
      expect(screen.getByText(LL.EarnScreen.keepDigging())).toBeTruthy();
      expect(mockQuizClaim).toHaveBeenCalledTimes(1);
      expect(mockQuizClaim).toHaveBeenCalledWith({
        variables: { input: { id: quizId, skipRewards: false } },
      });
      expect(mockGoBack).not.toHaveBeenCalled();
      expect(toastShow).not.toHaveBeenCalled();
      expect(lastCustomModalProps().isVisible).toBe(false);
    });

    it('claims only once however often the right answer is pressed', async () => {
      await renderQuiz();
      await openQuiz(LL.EarnScreen.earnSats({ formattedNumber: 2 }));
      await answer(0);
      await answer(0);

      expect(mockQuizClaim).toHaveBeenCalledTimes(1);
    });

    it('does not claim while a claim is already loading', async () => {
      mockClaimLoading.mockReturnValue(true);
      await renderQuiz();
      await openQuiz(LL.EarnScreen.earnSats({ formattedNumber: 2 }));
      await answer(0);

      expect(mockQuizClaim).not.toHaveBeenCalled();
    });

    it('records a self-custodial completion on the device instead of claiming', async () => {
      mockUseIsSelfCustodialAccount.mockReturnValue(true);
      await renderQuiz({ isAvailable: false });
      await openQuiz(LL.common.continue());
      await answer(0);

      expect(mockMarkQuizCompleted).toHaveBeenCalledWith(quizId);
      expect(mockQuizClaim).not.toHaveBeenCalled();
    });

    it.each([
      ['no data', { data: undefined }],
      ['no quizClaim payload', { data: { quizClaim: null } }],
    ])('does nothing more when the claim returns %s', async (_label, result) => {
      mockQuizClaim.mockResolvedValue(result);
      await renderQuiz();
      await openQuiz(LL.EarnScreen.earnSats({ formattedNumber: 2 }));
      await answer(0);

      expect(mockQuizClaim).toHaveBeenCalledTimes(1);
      expect(mockGoBack).not.toHaveBeenCalled();
      expect(lastCustomModalProps().isVisible).toBe(false);
    });

    it('goes back and shows a toast for an error that has no no-rewards option', async () => {
      mockQuizClaim.mockResolvedValue(
        claimResult([
          { code: 'UNKNOWN', message: 'boom' },
          { code: null, message: 'bang' },
        ]),
      );
      await renderQuiz();
      await openQuiz(LL.EarnScreen.earnSats({ formattedNumber: 2 }));
      await answer(0);

      expect(mockGoBack).toHaveBeenCalledTimes(1);
      expect(toastShow).toHaveBeenCalledTimes(1);
      expect(jest.mocked(toastShow).mock.calls[0][0].message).toBe('boom, bang');
      expect(lastCustomModalProps().isVisible).toBe(false);
    });

    it('goes back with a toast for an error without a code', async () => {
      mockQuizClaim.mockResolvedValue(claimResult([{ message: 'no code' }]));
      await renderQuiz();
      await openQuiz(LL.EarnScreen.earnSats({ formattedNumber: 2 }));
      await answer(0);

      expect(jest.mocked(toastShow).mock.calls[0][0].message).toBe('no code');
    });

    it('claims without rewards and shows no modal when rewards are not available', async () => {
      mockQuizClaim.mockResolvedValue(
        claimResult([{ code: 'NOT_ENOUGH_BALANCE_FOR_QUIZ', message: 'empty' }]),
      );
      await renderQuiz({ isAvailable: false });
      await openQuiz(LL.common.continue());
      await answer(0);

      expect(mockQuizClaim).toHaveBeenCalledWith({
        variables: { input: { id: quizId, skipRewards: true } },
      });
      expect(mockGoBack).not.toHaveBeenCalled();
      expect(toastShow).not.toHaveBeenCalled();
      expect(lastCustomModalProps().isVisible).toBe(false);
      // A skipRewards claim marks nothing when no error code is passed along.
      expect(errorCodeAlertAlreadyShown('NOT_ENOUGH_BALANCE_FOR_QUIZ')).toBe(false);
    });

    it('closes the sheet when its backdrop is pressed', async () => {
      await renderQuiz();
      await openQuiz(LL.EarnScreen.earnSats({ formattedNumber: 2 }));

      await act(async () => {
        await fireEvent.press(sheetBackdrop());
      });

      expect(lastQuizModalProps().isVisible).toBe(false);
      expect(screen.queryByText(answers[0])).toBeNull();
    });

    it('closes the sheet when it is swiped down', async () => {
      await renderQuiz();
      await openQuiz(LL.EarnScreen.earnSats({ formattedNumber: 2 }));

      await act(async () => {
        lastQuizModalProps().onSwipeComplete();
      });

      expect(lastQuizModalProps().isVisible).toBe(false);
    });

    it('closes the sheet, waits for it to slide away, then goes back on keep digging', async () => {
      await renderQuiz();
      await openQuiz(LL.EarnScreen.earnSats({ formattedNumber: 2 }));
      await answer(0);

      await act(async () => {
        await fireEvent.press(screen.getByText(LL.EarnScreen.keepDigging()));
      });

      expect(lastQuizModalProps().isVisible).toBe(false);
      expect(mockSleep).toHaveBeenCalledWith(100);
      expect(mockGoBack).toHaveBeenCalledTimes(1);
    });
  });

  describe('no-rewards modal', () => {
    // Looks off: the server-message fallback stored for this default case is never
    // shown, since only the five codes with their own copy ever open the modal.
    it('titles the closed modal with the generic error before any claim', async () => {
      await renderQuiz();

      expect(lastCustomModalProps()).toEqual(
        expect.objectContaining({
          isVisible: false,
          title: LL.EarnScreen.somethingNotRight(),
          primaryButtonTitle: LL.EarnScreen.continueNoRewards(),
          secondaryButtonTitle: LL.common.close(),
        }),
      );
      expect(lastCustomModalProps().body.props.children.props.children).toBe(
        LL.EarnScreen.customErrorMessage(),
      );
    });

    it.each([
      ['INVALID_PHONE_FOR_QUIZ', LL.EarnScreen.customMessages.invalidPhoneForQuiz],
      ['INVALID_IP_METADATA', LL.EarnScreen.customMessages.invalidIpMetadata],
      ['QUIZ_CLAIMED_TOO_EARLY', LL.EarnScreen.customMessages.claimedTooEarly],
      ['NOT_ENOUGH_BALANCE_FOR_QUIZ', LL.EarnScreen.customMessages.notEnoughBalanceForQuiz],
      ['INVALID_QUIZ_QUESTION_ID', LL.EarnScreen.customMessages.invalidQuizQuestionId],
    ])('explains %s and offers to continue without rewards', async (code, messages) => {
      mockQuizClaim.mockResolvedValue(claimResult([{ code, message: 'server says no' }]));
      await renderQuiz();
      await openQuiz(LL.EarnScreen.earnSats({ formattedNumber: 2 }));
      await answer(0);

      expect(screen.getByText(messages.title())).toBeTruthy();
      expect(screen.getByText(messages.message())).toBeTruthy();
      expect(screen.getByText(LL.EarnScreen.continueNoRewards())).toBeTruthy();
      expect(mockGoBack).not.toHaveBeenCalled();
      expect(toastShow).not.toHaveBeenCalled();
    });

    it('pops back to the main tabs when closed', async () => {
      mockQuizClaim.mockResolvedValue(
        claimResult([{ code: 'INVALID_IP_METADATA', message: 'ip' }]),
      );
      await renderQuiz();
      await openQuiz(LL.EarnScreen.earnSats({ formattedNumber: 2 }));
      await answer(0);

      await act(async () => {
        await fireEvent.press(screen.getByText(LL.common.close()));
      });

      expect(mockPopTo).toHaveBeenCalledWith('Primary');
      expect(lastCustomModalProps().isVisible).toBe(false);
    });

    // Runs last: continuing marks the code as shown for the rest of the app session.
    it('claims without rewards on continue, then skips the modal for that error next time', async () => {
      mockQuizClaim.mockResolvedValue(
        claimResult([{ code: 'QUIZ_CLAIMED_TOO_EARLY', message: 'too early' }]),
      );
      const firstVisit = await renderQuiz();
      await openQuiz(LL.EarnScreen.earnSats({ formattedNumber: 2 }));
      await answer(0);
      expect(errorCodeAlertAlreadyShown('QUIZ_CLAIMED_TOO_EARLY')).toBe(false);

      await act(async () => {
        await fireEvent.press(screen.getByText(LL.EarnScreen.continueNoRewards()));
      });

      expect(mockQuizClaim).toHaveBeenLastCalledWith({
        variables: { input: { id: quizId, skipRewards: true } },
      });
      expect(errorCodeAlertAlreadyShown('QUIZ_CLAIMED_TOO_EARLY')).toBe(true);
      expect(lastCustomModalProps().isVisible).toBe(false);
      expect(mockGoBack).not.toHaveBeenCalled();
      await firstVisit.unmount();

      mockQuizClaim.mockClear();
      await renderQuiz();
      await openQuiz(LL.EarnScreen.earnSats({ formattedNumber: 2 }));
      await answer(0);

      expect(mockQuizClaim.mock.calls).toEqual([
        [{ variables: { input: { id: quizId, skipRewards: false } } }],
        [{ variables: { input: { id: quizId, skipRewards: true } } }],
      ]);
      expect(lastCustomModalProps().isVisible).toBe(false);
    });
  });
});
