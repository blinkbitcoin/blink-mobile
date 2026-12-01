import TypesafeI18n from '@app/i18n/i18n-react';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { ShareCircles } from '@app/screens/people-screen/circles/share-circles-card';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render } from '@testing-library/react-native';
import type React from 'react';

const mockShare = jest.fn();

jest.mock('@app/screens/people-screen/circles/use-circles-card', () => {
  const ReactActual = jest.requireActual<typeof React>('react');
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    useCirclesCard: () => ({
      ShareImg: ReactActual.createElement(Text, null, 'share image'),
      share: mockShare,
    }),
  };
});

jest.mock('@app/components/atomic/galoy-icon-button', () => {
  const ReactActual = jest.requireActual<typeof React>('react');
  const { Pressable } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    GaloyIconButton: ({ name, onPress }: { name: string; onPress: () => void }) =>
      ReactActual.createElement(Pressable, { testID: `icon-button-${name}`, onPress }),
  };
});

loadLocale('en');

const renderCard = () =>
  render(
    <ThemeProvider>
      <TypesafeI18n locale="en">
        <ShareCircles />
      </TypesafeI18n>
    </ThemeProvider>,
  );

describe('ShareCircles', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders the share image from the circles card hook and the share label', () => {
    const { getByText, getByTestId } = renderCard();

    expect(getByText('share image')).toBeTruthy();
    expect(getByText('Share your circles')).toBeTruthy();
    expect(getByTestId('icon-button-share')).toBeTruthy();
  });

  it('shares when the share icon is pressed', () => {
    const { getByTestId } = renderCard();

    fireEvent.press(getByTestId('icon-button-share'));

    expect(mockShare).toHaveBeenCalledTimes(1);
  });

  it('shares when the card is released', () => {
    const { getByText } = renderCard();

    fireEvent(getByText('Share your circles'), 'pressOut');

    expect(mockShare).toHaveBeenCalledTimes(1);
  });
});
