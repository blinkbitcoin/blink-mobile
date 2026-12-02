import TypesafeI18n from '@app/i18n/i18n-react';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import Clipboard from '@react-native-clipboard/clipboard';
import { ThemeProvider } from '@rn-vui/themed';
import { act, fireEvent, render } from '@testing-library/react-native';
import { Alert, Platform, Share } from 'react-native';

jest.mock('react-native-modal', () => jest.requireActual('@mocks/react-native-modal-mock'));

/** Mocked at the module the index re-exports: spreading `react-native` itself pulls in the
 *  whole index eagerly and the dev-menu TurboModule throws under jest. */
const mockWindow = { width: 360, height: 800, scale: 2, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => mockWindow,
}));

const mockQrProps = jest.fn();
jest.mock('react-native-qrcode-svg', () => ({
  __esModule: true,
  default: (props: { size: number; value: string }) => {
    const RN = jest.requireActual<typeof import('react-native')>('react-native');
    const ReactNs = jest.requireActual<typeof import('react')>('react');
    mockQrProps(props);
    return ReactNs.createElement(RN.View, { testID: 'invite-qr' });
  },
}));

jest.mock('@app/components/atomic/blink-icon', () => ({
  BlinkIcon: () => null,
}));

jest.mock('@app/components/blink-toast', () => ({
  BlinkToast: () => null,
}));

const mockToastShow = jest.fn();
jest.mock('@app/utils/toast', () => ({
  toastShow: (...args: unknown[]) => mockToastShow(...args),
}));

const mockReportError = jest.fn();
jest.mock('@app/utils/error-logging', () => ({
  reportError: (...args: unknown[]) => mockReportError(...args),
}));

const mockUseInviteQuery = jest.fn();
jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useInviteQuery: () => mockUseInviteQuery(),
}));

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate }),
}));

import { InviteModal } from '@app/components/invite-modal';

loadLocale('en');
const LL = i18nObject('en');

const originalPlatformOS = Platform.OS;
const setPlatformOS = (os: string) =>
  Object.defineProperty(Platform, 'OS', { configurable: true, value: os });

const withUsername = (username: string | null) =>
  mockUseInviteQuery.mockReturnValue({
    data: { me: { __typename: 'User', id: 'user-id', username } },
  });

const renderModal = async (setIsVisible = jest.fn(), isVisible = true) =>
  render(
    <ThemeProvider>
      <TypesafeI18n locale="en">
        <InviteModal isVisible={isVisible} setIsVisible={setIsVisible} />
      </TypesafeI18n>
    </ThemeProvider>,
  );

const lastQrProps = () => mockQrProps.mock.calls[mockQrProps.mock.calls.length - 1][0];

describe('InviteModal', () => {
  let shareSpy: jest.SpyInstance;
  let alertSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    mockWindow.scale = 2;
    withUsername('alice');
    shareSpy = jest.spyOn(Share, 'share');
    alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  });

  afterEach(() => {
    shareSpy.mockRestore();
    alertSpy.mockRestore();
    setPlatformOS(originalPlatformOS);
  });

  it('renders nothing while hidden', async () => {
    const { queryByText } = await renderModal(jest.fn(), false);

    expect(queryByText(LL.Circles.inviteFriendToBlink())).toBeNull();
  });

  it("shows the invite link for the user's username as text and QR code", async () => {
    const { getByText } = await renderModal();

    expect(getByText(LL.Circles.inviteFriendToBlink())).toBeTruthy();
    expect(getByText('https://get.blink.sv/alice')).toBeTruthy();
    expect(lastQrProps()).toEqual(
      expect.objectContaining({ value: 'https://get.blink.sv/alice', size: 280 }),
    );
  });

  it('falls back to the bare invite link without a username', async () => {
    mockUseInviteQuery.mockReturnValue({ data: undefined });

    const { getByText } = await renderModal();

    expect(getByText('https://get.blink.sv')).toBeTruthy();
    expect(lastQrProps().value).toBe('https://get.blink.sv');
  });

  describe('QR code size', () => {
    it('shrinks on dense Android screens', async () => {
      setPlatformOS('android');
      mockWindow.scale = 3.5;

      await renderModal();

      expect(lastQrProps().size).toBe(195);
    });

    it('stays full size on Android at a scale of 3 or less', async () => {
      setPlatformOS('android');
      mockWindow.scale = 3;

      await renderModal();

      expect(lastQrProps().size).toBe(280);
    });

    it('stays full size on iOS even on dense screens', async () => {
      setPlatformOS('ios');
      mockWindow.scale = 3.5;

      await renderModal();

      expect(lastQrProps().size).toBe(280);
    });
  });

  it('copies the invite link from the Copy action', async () => {
    const { getByText } = await renderModal();

    await fireEvent.press(getByText(LL.PeopleScreen.copy()));

    expect(Clipboard.setString).toHaveBeenCalledWith('https://get.blink.sv/alice');
    expect(mockToastShow).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'success',
        message: LL.Circles.copiedInviteLink(),
      }),
    );
  });

  it('copies the invite link when the QR card is pressed', async () => {
    const { getByTestId } = await renderModal();

    // PressableCard fires its onPress on press-out; the event bubbles up from the QR code
    await fireEvent(getByTestId('invite-qr'), 'pressOut');

    expect(Clipboard.setString).toHaveBeenCalledWith('https://get.blink.sv/alice');
  });

  it.each([
    ['shared with an activity type', { action: Share.sharedAction, activityType: 'x' }],
    ['shared', { action: Share.sharedAction, activityType: null }],
    ['dismissed', { action: Share.dismissedAction }],
    ['an unknown action', { action: 'other' }],
  ])('shares the invite link and does nothing more when %s', async (_label, result) => {
    shareSpy.mockResolvedValue(result);
    const { getByText } = await renderModal();

    await act(async () => {
      await fireEvent.press(getByText(LL.Circles.share()));
    });

    expect(shareSpy).toHaveBeenCalledWith({ message: 'https://get.blink.sv/alice' });
    expect(mockReportError).not.toHaveBeenCalled();
    expect(alertSpy).not.toHaveBeenCalled();
  });

  it('reports and alerts when sharing throws an Error', async () => {
    const error = new Error('share failed');
    shareSpy.mockRejectedValue(error);
    const { getByText } = await renderModal();

    await act(async () => {
      await fireEvent.press(getByText(LL.Circles.share()));
    });

    expect(mockReportError).toHaveBeenCalledWith('invite-modal', error);
    expect(alertSpy).toHaveBeenCalledWith('share failed');
  });

  it('swallows a non-Error rejection from sharing silently', async () => {
    shareSpy.mockRejectedValue('not an error');
    const { getByText } = await renderModal();

    await act(async () => {
      await fireEvent.press(getByText(LL.Circles.share()));
    });

    expect(mockReportError).not.toHaveBeenCalled();
    expect(alertSpy).not.toHaveBeenCalled();
  });

  it.each([
    ['the close button', 'close'],
    ['the backdrop', 'backdrop'],
  ])('closes when %s is pressed', async (_label, testID) => {
    const setIsVisible = jest.fn();
    const { getByTestId } = await renderModal(setIsVisible);

    await fireEvent.press(getByTestId(testID));

    expect(setIsVisible).toHaveBeenCalledWith(false);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('closes and opens the circles dashboard from the Blink Circles link', async () => {
    const setIsVisible = jest.fn();
    const { getByText } = await renderModal(setIsVisible);

    await fireEvent.press(getByText(LL.Circles.titleBlinkCircles()));

    expect(setIsVisible).toHaveBeenCalledWith(false);
    expect(mockNavigate).toHaveBeenCalledWith('circlesDashboard');
  });
});
