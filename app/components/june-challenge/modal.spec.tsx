import TypesafeI18n from '@app/i18n/i18n-react';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render } from '@testing-library/react-native';
import { Linking } from 'react-native';

jest.mock('react-native-modal', () => jest.requireActual('@mocks/react-native-modal-mock'));

const mockBlinkIcon = jest.fn();
jest.mock('@app/components/atomic/blink-icon', () => ({
  BlinkIcon: (props: { name: string; size?: number }) => {
    mockBlinkIcon(props);
    return null;
  },
}));

jest.mock('@app/components/blink-toast', () => ({
  BlinkToast: () => null,
}));

const mockShare = jest.fn();
jest.mock('@app/screens/people-screen/circles/use-circles-card', () => ({
  useCirclesCard: () => ({
    ShareImg: jest
      .requireActual<typeof import('react')>('react')
      .createElement(
        jest.requireActual<typeof import('react-native')>('react-native').Text,
        null,
        'share-image',
      ),
    share: mockShare,
  }),
}));

import { JuneChallengeModal } from '@app/components/june-challenge/modal';

loadLocale('en');
const LL = i18nObject('en');

const LEARN_MORE_PAGE_URL = 'https://sv24.adoptingbitcoin.org/';

const renderModal = async (setIsVisible = jest.fn(), isVisible = true) =>
  render(
    <ThemeProvider>
      <TypesafeI18n locale="en">
        <JuneChallengeModal isVisible={isVisible} setIsVisible={setIsVisible} />
      </TypesafeI18n>
    </ThemeProvider>,
  );

describe('JuneChallengeModal', () => {
  let openURLSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    openURLSpy = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  });

  afterEach(() => {
    openURLSpy.mockRestore();
  });

  it('renders nothing while hidden', async () => {
    const { queryByText } = await renderModal(jest.fn(), false);

    expect(queryByText(LL.Circles.juneChallenge.title())).toBeNull();
  });

  it('shows the challenge details, the circles share image and the learn-more link', async () => {
    const { getByText } = await renderModal();

    expect(getByText(LL.Circles.juneChallenge.title())).toBeTruthy();
    expect(getByText(LL.Circles.juneChallenge.details())).toBeTruthy();
    expect(getByText('share-image')).toBeTruthy();
    expect(getByText(LL.Circles.shareCircles())).toBeTruthy();
    expect(getByText(LEARN_MORE_PAGE_URL)).toBeTruthy();
    expect(mockBlinkIcon).toHaveBeenCalledWith(expect.objectContaining({ name: 'rank', size: 40 }));
  });

  it('prefixes the learn-more link with the learn more copy', async () => {
    const { getByText } = await renderModal();

    expect(getByText(`${LL.Circles.learnMore()}${LEARN_MORE_PAGE_URL}`)).toBeTruthy();
  });

  it('shares the circles card from the share button', async () => {
    const { getByText } = await renderModal();

    await fireEvent.press(getByText(LL.Circles.shareCircles()));

    expect(mockShare).toHaveBeenCalledTimes(1);
  });

  it('opens the learn-more page when its link is pressed', async () => {
    const { getByText } = await renderModal();

    await fireEvent.press(getByText(LEARN_MORE_PAGE_URL));

    expect(openURLSpy).toHaveBeenCalledWith(LEARN_MORE_PAGE_URL);
  });

  it.each([
    ['the close button', 'close'],
    ['the backdrop', 'backdrop'],
  ])('closes when %s is pressed', async (_label, testID) => {
    const setIsVisible = jest.fn();
    const { getByTestId } = await renderModal(setIsVisible);

    await fireEvent.press(getByTestId(testID));

    expect(setIsVisible).toHaveBeenCalledTimes(1);
    expect(setIsVisible).toHaveBeenCalledWith(false);
  });
});
