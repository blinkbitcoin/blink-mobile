import type { Quiz } from '@app/graphql/generated';
import TypesafeI18n from '@app/i18n/i18n-react';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { light } from '@app/rne-theme/colors';
import theme from '@app/rne-theme/theme';
import { EarnMapScreen } from '@app/screens/earns-map-screen';
import { ThemeProvider } from '@rn-vui/themed';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type React from 'react';
import { StyleSheet } from 'react-native';
import type { TestInstance as ReactTestInstance } from 'test-renderer';

import { flushEffects } from '../../../__tests__/helpers/flush-effects';

// The svg transform stubs every illustration to the same empty component; give each
// one a testID so the tests can tell which tile the map drew.
const MockSvg = ({ mockTestID, ...props }: { mockTestID: string }) => {
  const RNs = jest.requireActual<typeof import('react-native')>('react-native');
  return <RNs.View testID={mockTestID} {...props} />;
};
function mockSvg(testID: string) {
  return {
    __esModule: true,
    default: (props: object) => <MockSvg mockTestID={testID} {...props} />,
  };
}
jest.mock('./bitcoin-circle-01.svg', () => mockSvg('bitcoin-circle'));
jest.mock('./bottom-start-01.svg', () => mockSvg('bottom-start'));
jest.mock('./left-finished-01.svg', () => mockSvg('left-finished'));
jest.mock('./left-last-section-ongoing-01.svg', () => mockSvg('left-last-ongoing'));
jest.mock('./left-last-section-to-do-01.svg', () => mockSvg('left-last-todo'));
jest.mock('./left-section-completed-01.svg', () => mockSvg('left-completed'));
jest.mock('./left-section-ongoing-01.svg', () => mockSvg('left-ongoing'));
jest.mock('./left-section-to-do-01.svg', () => mockSvg('left-todo'));
jest.mock('./right-finished-01.svg', () => mockSvg('right-finished'));
jest.mock('./right-first-section-to-do-01.svg', () => mockSvg('right-first'));
jest.mock('./right-last-section-ongoing-01.svg', () => mockSvg('right-last-ongoing'));
jest.mock('./right-last-section-to-do-01.svg', () => mockSvg('right-last-todo'));
jest.mock('./right-section-completed-01.svg', () => mockSvg('right-completed'));
jest.mock('./right-section-ongoing-01.svg', () => mockSvg('right-ongoing'));
jest.mock('./right-section-to-do-01.svg', () => mockSvg('right-todo'));
jest.mock('./text-block-medium.svg', () => mockSvg('text-block'));

const tileIds = [
  'left-finished',
  'left-last-ongoing',
  'left-last-todo',
  'left-completed',
  'left-ongoing',
  'left-todo',
  'right-finished',
  'right-first',
  'right-last-ongoing',
  'right-last-todo',
  'right-completed',
  'right-ongoing',
  'right-todo',
];

/**
 * The map has 19 sections, so its last one always sits on the right. The tests shrink
 * the section list to reach both sides: whichever keys are left in this object are the
 * sections the screen (and the helpers it reads them through) see.
 */
const mockEarnSections: Record<string, { questions: readonly string[] }> = {};
jest.mock('@app/screens/earns-screen/sections', () => {
  const actual = jest.requireActual('@app/screens/earns-screen/sections');
  // A getter: this factory runs before the object above is initialised.
  return {
    ...actual,
    get earnSections() {
      return mockEarnSections;
    },
  };
});
const allEarnSections: Record<string, { questions: readonly string[] }> = jest.requireActual(
  '@app/screens/earns-screen/sections',
).earnSections;

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate }),
}));

jest.mock('react-native-modal', () => jest.requireActual('@mocks/react-native-modal-mock'));

/**
 * The map's Pressable and ScrollView are stood in by host elements carrying the props the
 * screen hands them, so a section's press handler, disabled flag and style function can be
 * read from the tree. The ScrollView stand-in exposes the scrollToEnd the screen calls
 * through its ref.
 */
const mockScrollToEnd = jest.fn();
jest.mock('react-native-gesture-handler', () => {
  const ReactActual = jest.requireActual<typeof import('react')>('react');
  const actual = jest.requireActual('react-native-gesture-handler');
  const ScrollView = ReactActual.forwardRef((props: Record<string, unknown>, ref) => {
    ReactActual.useImperativeHandle(ref, () => ({ scrollToEnd: mockScrollToEnd }));
    return ReactActual.createElement('ScrollView', props);
  });
  const Pressable = (props: Record<string, unknown>) =>
    ReactActual.createElement('Pressable', props);
  return { ...actual, ScrollView, Pressable };
});

jest.mock('@app/components/backend-feature-gate', () => {
  const { Text, View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    BackendFeatureGate: ({
      featureName,
      children,
    }: {
      featureName: string;
      children: React.ReactNode;
    }) => (
      <View testID="backend-feature-gate">
        <Text>{`gate: ${featureName}`}</Text>
        {children}
      </View>
    ),
  };
});

jest.mock('@app/components/mountain-header', () => {
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    MountainHeader: (props: { amount: string; color: string; isAvailable: boolean }) => (
      <Text testID="mountain-header">{`${props.amount} ${props.color} ${props.isAvailable}`}</Text>
    ),
  };
});

const mockUseQuizServer = jest.fn();
jest.mock('@app/screens/earns-map-screen/use-quiz-server', () => ({
  useQuizServer: (...args: unknown[]) => mockUseQuizServer(...args),
}));

const mockUseIsSelfCustodialAccount = jest.fn();
jest.mock('@app/hooks/use-is-self-custodial-account', () => ({
  useIsSelfCustodialAccount: () => mockUseIsSelfCustodialAccount(),
}));

loadLocale('en');
const LL = i18nObject('en');
type SectionKey = keyof typeof LL.EarnScreen.earnSections;
const sectionKeys = Object.keys(allEarnSections) as SectionKey[];
const sectionTitle = (index: number) => LL.EarnScreen.earnSections[sectionKeys[index]].title();

const useSections = (count: number) => {
  for (const key of Object.keys(mockEarnSections)) delete mockEarnSections[key];
  sectionKeys.slice(0, count).forEach((key) => {
    mockEarnSections[key] = allEarnSections[key];
  });
};

/**
 * Server data for a map with the first `completedSections` sections done and
 * `completedInCurrent` quizzes of the next one done; `lastNotBefore` (in seconds)
 * goes on the last quiz of that next section.
 */
const quizData = ({
  completedSections,
  completedInCurrent = 0,
  lastNotBefore,
}: {
  completedSections: number;
  completedInCurrent?: number;
  lastNotBefore?: number;
}): Quiz[] =>
  sectionKeys.flatMap((key, sectionIndex) => {
    const { questions } = allEarnSections[key];
    return questions.map((id, quizIndex) => ({
      __typename: 'Quiz' as const,
      id,
      amount: 1,
      completed:
        sectionIndex < completedSections ||
        (sectionIndex === completedSections && quizIndex < completedInCurrent),
      notBefore:
        sectionIndex === completedSections && quizIndex === questions.length - 1
          ? lastNotBefore
          : undefined,
    }));
  });

const serve = (quizServerData: Quiz[], { loading = false, earnedSats = 7 } = {}) =>
  mockUseQuizServer.mockReturnValue({ loading, quizServerData, earnedSats });

// The gesture-handler ScrollView sets state on the next tick after mounting.
const renderMap = async () => {
  const view = await render(
    <ThemeProvider theme={theme}>
      <TypesafeI18n locale="en">
        <EarnMapScreen />
      </TypesafeI18n>
    </ThemeProvider>,
  );
  await flushEffects();
  return view;
};

// Sections are drawn last-first; return the tiles in section order.
const tilesInSectionOrder = () =>
  screen.container
    .queryAll((node) => tileIds.includes(node.props.testID))
    .map((node) => node.props.testID as string)
    .reverse();

const sectionPressable = (index: number): ReactTestInstance => {
  let node: ReactTestInstance | null = screen.getByText(sectionTitle(index));
  while (node && node.type !== 'Pressable') node = node.parent;
  if (!node) throw new Error('section pressable not found');
  return node;
};

// The absolutely positioned box around a section's pressable.
const sectionBoxStyle = (index: number) => {
  let node: ReactTestInstance | null = sectionPressable(index);
  while (node && StyleSheet.flatten(node.props.style)?.position !== 'absolute') {
    node = node.parent;
  }
  return StyleSheet.flatten(node?.props.style);
};

const sectionProgressWidth = (index: number) =>
  sectionPressable(index)
    .queryAll((node) => StyleSheet.flatten(node.props.style)?.height === 3)
    .map((node) => StyleSheet.flatten(node.props.style).width)[0];

const press = async (node: ReactTestInstance) => {
  await act(async () => {
    await fireEvent.press(node);
  });
};

const pressSection = async (index: number) => {
  await act(async () => {
    await fireEvent.press(sectionPressable(index));
  });
};

describe('EarnMapScreen flows', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useSections(4);
    mockUseIsSelfCustodialAccount.mockReturnValue(false);
    serve(quizData({ completedSections: 0 }));
  });

  describe('loading', () => {
    it('asks for fresh quiz data and shows a spinner while it loads', async () => {
      serve([], { loading: true });

      await renderMap();

      expect(mockUseQuizServer).toHaveBeenCalledWith({ fetchPolicy: 'network-only' });
      const spinners = screen.container.queryAll((node) => node.type === 'ActivityIndicator');
      expect(spinners).toHaveLength(1);
      expect(spinners[0].props).toEqual(
        expect.objectContaining({ size: 'large', color: light._blue }),
      );
      expect(screen.queryByText(sectionTitle(0))).toBeNull();
    });
  });

  describe('account gate', () => {
    it('puts a custodial account behind the backend feature gate with rewards on', async () => {
      await renderMap();

      expect(screen.getByText(`gate: ${LL.BackendFeatureGate.featureEarn()}`)).toBeTruthy();
      expect(screen.getByTestId('mountain-header').props.children).toBe(`7 ${light._sky} true`);
      expect(screen.getByText(LL.EarnScreen.motivatingBadger())).toBeTruthy();
    });

    it('shows a self-custodial account the map directly, without rewards', async () => {
      mockUseIsSelfCustodialAccount.mockReturnValue(true);

      await renderMap();

      expect(screen.queryByTestId('backend-feature-gate')).toBeNull();
      expect(screen.getByTestId('mountain-header').props.children).toBe(`7 ${light._sky} false`);
      expect(screen.getByText(LL.EarnScreen.motivatingBadgerNoRewards())).toBeTruthy();
    });
  });

  describe('map tiles', () => {
    it('starts a fresh map with the first-section tile and the badger', async () => {
      await renderMap();

      expect(tilesInSectionOrder()).toEqual([
        'right-first',
        'left-todo',
        'right-todo',
        'left-last-todo',
      ]);
      expect(screen.getByTestId('bottom-start').props).toEqual(
        expect.objectContaining({ height: 159, width: 134 }),
      );
      expect(sectionBoxStyle(0)).toEqual(
        expect.objectContaining({ bottom: 30, left: 200, opacity: 1 }),
      );
      expect(sectionBoxStyle(1)).toEqual(
        expect.objectContaining({ bottom: 30, left: 35, opacity: 0.5 }),
      );
      expect(sectionProgressWidth(0)).toBe('0%');
      expect(sectionPressable(0).props.disabled).toBe(false);
      expect(sectionPressable(1).props.disabled).toBe(true);
      expect(screen.getAllByTestId('bitcoin-circle')[0].props).toEqual(
        expect.objectContaining({ width: 50, height: 50 }),
      );
    });

    it('shows the first section ongoing once part of it is done', async () => {
      useSections(3);
      serve(quizData({ completedSections: 0, completedInCurrent: 2 }));

      await renderMap();

      expect(tilesInSectionOrder()).toEqual(['right-ongoing', 'left-todo', 'right-last-todo']);
      expect(screen.queryByTestId('bottom-start')).toBeNull();
      expect(screen.getByText(LL.EarnScreen.motivatingBadger())).toBeTruthy();
      expect(sectionBoxStyle(0).bottom).toBe(80);
      expect(sectionProgressWidth(0)).toBe('40%');
    });

    it('marks finished sections complete and the next one ongoing on the left', async () => {
      serve(quizData({ completedSections: 1 }));

      await renderMap();

      expect(tilesInSectionOrder()).toEqual([
        'right-completed',
        'left-ongoing',
        'right-todo',
        'left-last-todo',
      ]);
      expect(screen.queryByText(LL.EarnScreen.motivatingBadger())).toBeNull();
      expect(sectionBoxStyle(0).bottom).toBe(30);
      expect(sectionBoxStyle(1).bottom).toBe(80);
      expect(sectionProgressWidth(0)).toBe('100%');
      expect(sectionProgressWidth(1)).toBe('0%');
      expect(sectionProgressWidth(2)).toBe('0%');
    });

    it('draws an ongoing section on the right', async () => {
      serve(quizData({ completedSections: 2 }));

      await renderMap();

      expect(tilesInSectionOrder()).toEqual([
        'right-completed',
        'left-completed',
        'right-ongoing',
        'left-last-todo',
      ]);
    });

    it('draws the last section ongoing on the left', async () => {
      serve(quizData({ completedSections: 3 }));

      await renderMap();

      expect(tilesInSectionOrder()).toEqual([
        'right-completed',
        'left-completed',
        'right-completed',
        'left-last-ongoing',
      ]);
    });

    it('draws the last section ongoing on the right', async () => {
      useSections(3);
      serve(quizData({ completedSections: 2 }));

      await renderMap();

      expect(tilesInSectionOrder()).toEqual([
        'right-completed',
        'left-completed',
        'right-last-ongoing',
      ]);
    });

    it('finishes an odd-length map on the left with an orange sky', async () => {
      useSections(3);
      serve(quizData({ completedSections: 3 }));

      await renderMap();

      expect(screen.getByText(LL.EarnScreen.finishText())).toBeTruthy();
      expect(screen.getByTestId('left-finished')).toBeTruthy();
      expect(screen.queryByTestId('right-finished')).toBeNull();
      expect(screen.getByTestId('mountain-header').props.children).toBe(
        `7 ${light.staticBrandOrange} true`,
      );
    });

    it('finishes an even-length map on the right', async () => {
      serve(quizData({ completedSections: 4 }));

      await renderMap();

      expect(screen.getByTestId('right-finished')).toBeTruthy();
      expect(screen.queryByTestId('left-finished')).toBeNull();
    });

    it('dims a section while it is pressed', async () => {
      await renderMap();

      const style = sectionPressable(0).props.style;
      expect(style({ pressed: true })).toEqual({ opacity: 0.2 });
      expect(style({ pressed: false })).toBe(false);
    });

    it('scrolls to the bottom, where the map starts, whenever its content resizes', async () => {
      const view = await renderMap();

      const [scrollView] = screen.container.queryAll(
        (node) => typeof node.props.onContentSizeChange === 'function',
      );
      const scrollToEnd = mockScrollToEnd;
      const onContentSizeChange = scrollView.props.onContentSizeChange;

      await act(() => onContentSizeChange());
      const callsWhileMounted = scrollToEnd.mock.calls.length;
      expect(callsWhileMounted).toBeGreaterThan(0);

      // Once unmounted the ref is cleared and a late resize is ignored.
      await view.unmount();
      await act(() => onContentSizeChange());
      expect(scrollToEnd).toHaveBeenCalledTimes(callsWhileMounted);
    });
  });

  describe('opening a section', () => {
    it('opens the current section with rewards for a custodial account', async () => {
      await renderMap();

      await pressSection(0);

      expect(mockNavigate).toHaveBeenCalledWith('earnsSection', {
        section: sectionKeys[0],
        isAvailable: true,
      });
    });

    it('opens a completed section again', async () => {
      serve(quizData({ completedSections: 2 }));
      await renderMap();

      await pressSection(0);

      expect(mockNavigate).toHaveBeenCalledWith('earnsSection', {
        section: sectionKeys[0],
        isAvailable: true,
      });
    });

    it('opens the current section once its wait has passed', async () => {
      serve(
        quizData({
          completedSections: 1,
          lastNotBefore: Math.floor(Date.now() / 1000) - 60,
        }),
      );
      await renderMap();

      await pressSection(1);

      expect(mockNavigate).toHaveBeenCalledWith('earnsSection', {
        section: sectionKeys[1],
        isAvailable: true,
      });
    });

    describe('before the one-section-a-day wait is over', () => {
      beforeEach(() => {
        serve(
          quizData({
            completedSections: 1,
            lastNotBefore: Math.floor(Date.now() / 1000) + 3600,
          }),
        );
      });

      it('explains the wait instead of opening the section', async () => {
        await renderMap();

        await pressSection(1);

        expect(mockNavigate).not.toHaveBeenCalled();
        expect(screen.getByText(LL.EarnScreen.customMessages.oneSectionADay.title())).toBeTruthy();
        expect(
          screen.getByText(LL.EarnScreen.customMessages.oneSectionADay.message()),
        ).toBeTruthy();
      });

      it('closes the explanation without opening anything', async () => {
        await renderMap();
        await pressSection(1);

        await press(screen.getByText(LL.common.close()));

        expect(screen.queryByText(LL.EarnScreen.customMessages.oneSectionADay.title())).toBeNull();
        expect(mockNavigate).not.toHaveBeenCalled();
      });

      it('closes the explanation from its backdrop', async () => {
        await renderMap();
        await pressSection(1);

        await press(screen.getByTestId('backdrop'));

        expect(screen.queryByText(LL.EarnScreen.customMessages.oneSectionADay.title())).toBeNull();
      });

      it('continues without rewards, and opens the section directly after that', async () => {
        await renderMap();
        await pressSection(1);

        await press(screen.getByText(LL.EarnScreen.continueNoRewards()));

        expect(mockNavigate).toHaveBeenCalledWith('earnsSection', {
          section: sectionKeys[1],
          isAvailable: false,
        });
        expect(screen.queryByText(LL.EarnScreen.customMessages.oneSectionADay.title())).toBeNull();

        mockNavigate.mockClear();
        await pressSection(1);

        expect(mockNavigate).toHaveBeenCalledWith('earnsSection', {
          section: sectionKeys[1],
          isAvailable: false,
        });
        expect(screen.queryByText(LL.EarnScreen.customMessages.oneSectionADay.title())).toBeNull();
      });
    });
  });
});
