import { MayChallengeModal } from '@app/components/may-challenge/modal';
import TypesafeI18n from '@app/i18n/i18n-react';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render, within } from '@testing-library/react-native';
import { Linking } from 'react-native';

jest.mock('react-native-modal', () => jest.requireActual('@mocks/react-native-modal-mock'));

const mockShare = jest.fn();
jest.mock('@app/screens/people-screen/circles/use-circles-card', () => ({
  useCirclesCard: () => ({
    ShareImg: jest
      .requireActual('react')
      .createElement(jest.requireActual('react-native').Text, null, 'circles share image'),
    share: mockShare,
  }),
}));

// The toast host has its own spec and plays no part in this dialog.
jest.mock('@app/components/galoy-toast', () => ({ GaloyToast: () => null }));

loadLocale('en');

const renderModal = async (isVisible = true, setIsVisible = jest.fn()) =>
  render(
    <ThemeProvider>
      <TypesafeI18n locale="en">
        <MayChallengeModal isVisible={isVisible} setIsVisible={setIsVisible} />
      </TypesafeI18n>
    </ThemeProvider>,
  );

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
});

describe('MayChallengeModal', () => {
  it('renders nothing while closed', async () => {
    const { queryByText } = await renderModal(false);

    expect(queryByText('May Challenge!')).toBeNull();
  });

  it('explains the challenge, with the circles image to share', async () => {
    const { getByText } = await renderModal();

    expect(getByText('May Challenge!')).toBeTruthy();
    expect(getByText(/^Want a Bitcoin Pizza Day Party\?/)).toBeTruthy();
    expect(getByText('circles share image')).toBeTruthy();
  });

  it('shares the circles from the primary button', async () => {
    const { getByText } = await renderModal();

    await fireEvent.press(getByText('Share your circles'));

    expect(mockShare).toHaveBeenCalledTimes(1);
  });

  it("opens Blink's social links", async () => {
    const { getByText } = await renderModal();

    expect(getByText(/^Connect on social: /)).toBeTruthy();
    await fireEvent.press(getByText('https://linktr.ee/blinkbtc'));

    expect(Linking.openURL).toHaveBeenCalledWith('https://linktr.ee/blinkbtc');
  });

  it('opens the full details page, shown without its scheme', async () => {
    const { getByText } = await renderModal();

    expect(getByText(/^Full details at /)).toBeTruthy();
    await fireEvent.press(getByText('blink.sv/circles'));

    expect(Linking.openURL).toHaveBeenCalledWith('https://www.blink.sv/circles');
  });

  it('closes from the cross', async () => {
    const setIsVisible = jest.fn();
    const view = await renderModal(true, setIsVisible);

    // GaloyIconButton takes its testID from its icon name.
    await fireEvent.press(view.getByTestId('close'));

    expect(setIsVisible).toHaveBeenCalledWith(false);
  });

  it('closes from a tap on the backdrop', async () => {
    const setIsVisible = jest.fn();
    const { getByTestId } = await renderModal(true, setIsVisible);

    await fireEvent.press(getByTestId('backdrop'));

    expect(setIsVisible).toHaveBeenCalledWith(false);
  });

  it('keeps the share image inside the dialog', async () => {
    const { getByTestId } = await renderModal();

    expect(within(getByTestId('modal')).getByText('circles share image')).toBeTruthy();
  });
});
