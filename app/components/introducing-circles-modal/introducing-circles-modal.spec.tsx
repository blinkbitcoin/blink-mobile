import { useApolloClient } from '@apollo/client/react';
import { MockedProvider } from '@apollo/client/testing/react';
import TypesafeI18n from '@app/i18n/i18n-react';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render } from '@testing-library/react-native';
import type React from 'react';

jest.mock('react-native-modal', () => jest.requireActual('@mocks/react-native-modal-mock'));

const mockBlinkIcon = jest.fn();
jest.mock('@app/components/atomic/blink-icon', () => ({
  BlinkIcon: (props: { name: string; color?: string; size?: number }) => {
    mockBlinkIcon(props);
    return null;
  },
}));

const mockUseShownQuery = jest.fn();
jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useIntroducingCirclesModalShownQuery: () => mockUseShownQuery(),
}));

const mockSetShown = jest.fn();
jest.mock('@app/graphql/client-only-query', () => ({
  setIntroducingCirclesModalShown: (...args: unknown[]) => mockSetShown(...args),
}));

import { IntroducingCirclesModal } from '@app/components/introducing-circles-modal';

loadLocale('en');
const LL = i18nObject('en');

const mockProbeClient = jest.fn();
const ClientProbe: React.FC = () => {
  mockProbeClient(useApolloClient());
  return null;
};

const renderModal = async (isVisible: boolean, setIsVisible: (v: boolean) => void) =>
  render(
    <MockedProvider>
      <ThemeProvider>
        <TypesafeI18n locale="en">
          <ClientProbe />
          <IntroducingCirclesModal isVisible={isVisible} setIsVisible={setIsVisible} />
        </TypesafeI18n>
      </ThemeProvider>
    </MockedProvider>,
  );

describe('IntroducingCirclesModal', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('opens itself and marks the modal as shown when it has not been shown yet', async () => {
    mockUseShownQuery.mockReturnValue({ data: { introducingCirclesModalShown: false } });
    const setIsVisible = jest.fn();

    await renderModal(false, setIsVisible);

    expect(setIsVisible).toHaveBeenCalledWith(true);
    expect(mockSetShown).toHaveBeenCalledTimes(1);
    expect(mockProbeClient).toHaveBeenCalled();
    expect(mockSetShown).toHaveBeenCalledWith(mockProbeClient.mock.lastCall?.[0]);
  });

  it('also opens itself while the query has no data yet', async () => {
    mockUseShownQuery.mockReturnValue({ data: undefined });
    const setIsVisible = jest.fn();

    await renderModal(false, setIsVisible);

    expect(setIsVisible).toHaveBeenCalledWith(true);
    expect(mockSetShown).toHaveBeenCalledTimes(1);
  });

  it('stays closed and leaves the flag alone once it has been shown', async () => {
    mockUseShownQuery.mockReturnValue({ data: { introducingCirclesModalShown: true } });
    const setIsVisible = jest.fn();

    const { queryByText } = await renderModal(false, setIsVisible);

    expect(setIsVisible).not.toHaveBeenCalled();
    expect(mockSetShown).not.toHaveBeenCalled();
    expect(queryByText(LL.Circles.introducingCircles())).toBeNull();
  });

  it('shows the circles introduction with a people icon when visible', async () => {
    mockUseShownQuery.mockReturnValue({ data: { introducingCirclesModalShown: true } });

    const { getByText } = await renderModal(true, jest.fn());

    expect(getByText(LL.Circles.introducingCircles())).toBeTruthy();
    expect(getByText(LL.Circles.circlesExplainer())).toBeTruthy();
    expect(getByText(LL.Circles.viewMyCircles())).toBeTruthy();
    expect(mockBlinkIcon).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'people', size: 50 }),
    );
  });

  it.each([
    ['the close button', 'close'],
    ['the backdrop', 'backdrop'],
  ])('closes when %s is pressed', async (_label, testID) => {
    mockUseShownQuery.mockReturnValue({ data: { introducingCirclesModalShown: true } });
    const setIsVisible = jest.fn();

    const { getByTestId } = await renderModal(true, setIsVisible);
    await fireEvent.press(getByTestId(testID));

    expect(setIsVisible).toHaveBeenCalledTimes(1);
    expect(setIsVisible).toHaveBeenCalledWith(false);
  });

  it('closes when View my circles is pressed', async () => {
    mockUseShownQuery.mockReturnValue({ data: { introducingCirclesModalShown: true } });
    const setIsVisible = jest.fn();

    const { getByText } = await renderModal(true, setIsVisible);
    await fireEvent.press(getByText(LL.Circles.viewMyCircles()));

    expect(setIsVisible).toHaveBeenCalledWith(false);
  });
});
