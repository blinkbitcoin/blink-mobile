import { loadLocale } from '@app/i18n/i18n-util.sync';
import theme from '@app/rne-theme/theme';
import { CardPreapprovedScreen } from '@app/screens/card-screen/onboarding/card-flow/preapproved-screen';
import { act, fireEvent, render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { trigger } from 'react-native-haptic-feedback';
import { ContextForScreen } from '../../../../../__tests__/screens/helper';

/** The burst itself is covered by the confetti spec; here only its presence matters. */
jest.mock('@app/components/confetti', () => {
  const { View } = jest.requireActual('react-native');
  return { Confetti: () => <View testID="confetti" /> };
});

const mockPopTo = jest.fn();

jest.mock('@react-navigation/native', () => {
  const actualNav = jest.requireActual('@react-navigation/native');
  return {
    ...actualNav,
    useNavigation: () => ({
      popTo: mockPopTo,
    }),
  };
});

describe('CardPreapprovedScreen', () => {
  beforeEach(() => {
    loadLocale('en');
    jest.clearAllMocks();
  });

  it('renders without crashing', async () => {
    const { toJSON } = await render(
      <ContextForScreen>
        <CardPreapprovedScreen />
      </ContextForScreen>,
    );

    await act(async () => {});

    expect(toJSON()).toBeTruthy();
  });

  it('says the card is ready and that it can be activated now', async () => {
    const { getByText } = await render(
      <ContextForScreen>
        <CardPreapprovedScreen />
      </ContextForScreen>,
    );

    await act(async () => {});

    expect(getByText('Your Blink Card is ready!')).toBeTruthy();
    expect(getByText('You can now activate your card and start using it')).toBeTruthy();
  });

  it("sets the subtitle as the design's secondary paragraph", async () => {
    const { getByText } = await render(
      <ContextForScreen>
        <CardPreapprovedScreen />
      </ContextForScreen>,
    );

    await act(async () => {});

    expect(
      StyleSheet.flatten(
        getByText('You can now activate your card and start using it').props.style,
      ),
    ).toMatchObject({
      fontSize: 14,
      lineHeight: 18,
      color: theme.lightColors?.textSecondary,
    });
  });

  it('displays continue button', async () => {
    const { getByText } = await render(
      <ContextForScreen>
        <CardPreapprovedScreen />
      </ContextForScreen>,
    );

    await act(async () => {});

    expect(getByText('Close')).toBeTruthy();
  });

  it('celebrates the approval with confetti', async () => {
    const { getByTestId } = await render(
      <ContextForScreen>
        <CardPreapprovedScreen />
      </ContextForScreen>,
    );

    await act(async () => {});

    expect(getByTestId('confetti')).toBeTruthy();
  });

  it('celebrates the approval with one small haptic', async () => {
    const { rerender } = await render(
      <ContextForScreen>
        <CardPreapprovedScreen />
      </ContextForScreen>,
    );

    await act(async () => {});

    await rerender(
      <ContextForScreen>
        <CardPreapprovedScreen />
      </ContextForScreen>,
    );

    await act(async () => {});

    expect(trigger).toHaveBeenCalledTimes(1);
    expect(trigger).toHaveBeenCalledWith('notificationSuccess', expect.anything());
  });

  it('goes back to the Home under it on Close, rather than stacking another', async () => {
    const { getByText } = await render(
      <ContextForScreen>
        <CardPreapprovedScreen />
      </ContextForScreen>,
    );

    await act(async () => {});

    const button = getByText('Close');
    await act(async () => {
      await fireEvent.press(button);
    });

    expect(mockPopTo).toHaveBeenCalledWith('Primary');
  });
});
