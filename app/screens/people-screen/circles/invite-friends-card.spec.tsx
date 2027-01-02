import TypesafeI18n from '@app/i18n/i18n-react';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { InviteFriendsCard } from '@app/screens/people-screen/circles/invite-friends-card';
import { ThemeProvider } from '@rn-vui/themed';
import { act, fireEvent, render } from '@testing-library/react-native';
import type React from 'react';
import { Alert, Share } from 'react-native';

const mockUseInviteQuery = jest.fn();
const mockReportError = jest.fn();

jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useInviteQuery: (...args: unknown[]) => mockUseInviteQuery(...args),
}));

jest.mock('@app/utils/error-logging', () => ({
  reportError: (...args: unknown[]) => mockReportError(...args),
}));

jest.mock('@app/components/invite-modal', () => {
  const ReactActual = jest.requireActual<typeof React>('react');
  const { Pressable, Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    InviteModal: ({
      isVisible,
      setIsVisible,
    }: {
      isVisible: boolean;
      setIsVisible: (visible: boolean) => void;
    }) =>
      ReactActual.createElement(
        Pressable,
        { testID: 'invite-modal', onPress: () => setIsVisible(false) },
        ReactActual.createElement(Text, null, `invite modal visible: ${isVisible}`),
      ),
  };
});

jest.mock('@app/components/atomic/blink-icon-button', () => {
  const ReactActual = jest.requireActual<typeof React>('react');
  const { Pressable } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    BlinkIconButton: ({ name, onPress }: { name: string; onPress: () => void }) =>
      ReactActual.createElement(Pressable, { testID: `icon-button-${name}`, onPress }),
  };
});

loadLocale('en');

const renderCard = async () =>
  render(
    <ThemeProvider>
      <TypesafeI18n locale="en">
        <InviteFriendsCard />
      </TypesafeI18n>
    </ThemeProvider>,
  );

const pressShare = async (getByTestId: (id: string) => unknown) => {
  await act(async () => {
    await fireEvent.press(getByTestId('icon-button-share') as never);
  });
};

describe('InviteFriendsCard', () => {
  let shareSpy: jest.SpyInstance;
  let alertSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    mockUseInviteQuery.mockReturnValue({ data: { me: { id: '1', username: 'alice' } } });
    shareSpy = jest
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: Share.sharedAction, activityType: undefined });
    alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  });

  afterEach(() => {
    shareSpy.mockRestore();
    alertSpy.mockRestore();
  });

  it('renders the invite label with the invite modal hidden', async () => {
    const { getByText, getByTestId } = await renderCard();

    expect(mockUseInviteQuery).toHaveBeenCalledWith();
    expect(getByText('Invite a friend')).toBeTruthy();
    expect(getByText('invite modal visible: false')).toBeTruthy();
    expect(getByTestId('icon-button-share')).toBeTruthy();
    expect(getByTestId('icon-button-qr-code')).toBeTruthy();
  });

  it('opens the invite modal from the QR code button and lets the modal close itself', async () => {
    const { getByText, getByTestId } = await renderCard();

    await fireEvent.press(getByTestId('icon-button-qr-code'));
    expect(getByText('invite modal visible: true')).toBeTruthy();

    await fireEvent.press(getByTestId('invite-modal'));
    expect(getByText('invite modal visible: false')).toBeTruthy();
  });

  it('opens the invite modal when the card is released', async () => {
    const { getByText } = await renderCard();

    await fireEvent(getByText('Invite a friend'), 'pressOut');

    expect(getByText('invite modal visible: true')).toBeTruthy();
  });

  it.each([
    ['shared with an activity type', { action: Share.sharedAction, activityType: 'mail' }],
    ['shared without an activity type', { action: Share.sharedAction }],
    ['dismissed', { action: Share.dismissedAction }],
    ['finished with another action', { action: 'unknownAction' }],
  ])("shares the user's invite link and stays quiet when the share is %s", async (_l, result) => {
    shareSpy.mockResolvedValue(result);
    const { getByTestId } = await renderCard();

    await pressShare(getByTestId);

    expect(shareSpy).toHaveBeenCalledWith({ message: 'https://get.blink.sv/alice' });
    expect(alertSpy).not.toHaveBeenCalled();
    expect(mockReportError).not.toHaveBeenCalled();
  });

  it('shares the bare invite link when there is no username', async () => {
    mockUseInviteQuery.mockReturnValue({ data: undefined });
    const { getByTestId } = await renderCard();

    await pressShare(getByTestId);

    expect(shareSpy).toHaveBeenCalledWith({ message: 'https://get.blink.sv' });
  });

  it('reports and alerts the message when sharing throws an Error', async () => {
    const error = new Error('share failed');
    shareSpy.mockRejectedValue(error);
    const { getByTestId } = await renderCard();

    await pressShare(getByTestId);

    expect(mockReportError).toHaveBeenCalledWith('invite-friends', error);
    expect(alertSpy).toHaveBeenCalledWith('share failed');
  });

  it('ignores a thrown value that is not an Error', async () => {
    shareSpy.mockRejectedValue('not an error');
    const { getByTestId } = await renderCard();

    await pressShare(getByTestId);

    expect(mockReportError).not.toHaveBeenCalled();
    expect(alertSpy).not.toHaveBeenCalled();
  });
});
