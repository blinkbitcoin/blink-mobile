import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import { SectionCompleted } from '@app/screens/earns-screen/section-completed';
import type { RouteProp } from '@react-navigation/native';
import { fireEvent, render } from '@testing-library/react-native';

import { ContextForScreen } from '../../../__tests__/screens/helper';

const mockPopTo = jest.fn();
jest.mock('@react-navigation/native', () => {
  const actual = jest.requireActual('@react-navigation/native');
  return {
    ...actual,
    useNavigation: () => ({
      ...actual.useNavigation?.(),
      popTo: mockPopTo,
    }),
  };
});

const buildRoute = (
  params: RootStackParamList['sectionCompleted'],
): RouteProp<RootStackParamList, 'sectionCompleted'> => ({
  key: 'sectionCompleted',
  name: 'sectionCompleted',
  params,
});

describe('SectionCompleted', () => {
  const sectionTitle = 'Bitcoin: What is it?';
  let LL: ReturnType<typeof i18nObject>;

  beforeEach(() => {
    jest.clearAllMocks();
    loadLocale('en');
    LL = i18nObject('en');
  });

  const renderScreen = async () =>
    render(
      <ContextForScreen>
        <SectionCompleted route={buildRoute({ amount: 0, sectionTitle, isAvailable: false })} />
      </ContextForScreen>,
    );

  it('shows the completed section title', async () => {
    const { getByText } = await renderScreen();

    expect(getByText(LL.EarnScreen.sectionsCompleted())).toBeTruthy();
    expect(getByText(sectionTitle)).toBeTruthy();
  });

  it('pops back to the existing Primary tabs from the keep-digging button', async () => {
    const { getByText } = await renderScreen();

    await fireEvent.press(getByText(LL.EarnScreen.keepDigging()));

    expect(mockPopTo).toHaveBeenCalledWith('Primary');
  });

  it('pops back to the existing Primary tabs from the close cross', async () => {
    const { getByTestId } = await renderScreen();

    await fireEvent.press(getByTestId('icon-close'));

    expect(mockPopTo).toHaveBeenCalledWith('Primary');
  });
});
