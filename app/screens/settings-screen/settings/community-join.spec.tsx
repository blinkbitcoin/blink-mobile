import { SettingsRow } from '@app/screens/settings-screen/row';
import { JoinCommunitySetting } from '@app/screens/settings-screen/settings/community-join';
import { act, render } from '@testing-library/react-native';

let mockIsIos = false;
const mockContactModal = jest.fn();
const mockSupportMessage = jest.fn(
  ({ os, version, bankName }: { os: string; version: string; bankName: string }) =>
    `${bankName} ${os} ${version}`,
);
const mockEmailSubject = jest.fn(({ bankName }: { bankName: string }) => `${bankName} help`);

jest.mock('@app/utils/helper', () => ({
  ...jest.requireActual('@app/utils/helper'),
  get isIos() {
    return mockIsIos;
  },
}));

jest.mock('@app/screens/settings-screen/row', () => ({
  SettingsRow: jest.fn(() => null),
}));

jest.mock('@app/hooks', () => ({
  useAppConfig: () => ({ appConfig: { galoyInstance: { name: 'Blink' } } }),
}));

jest.mock('@app/components/contact-modal/contact-modal', () => ({
  __esModule: true,
  default: (props: unknown) => {
    mockContactModal(props);
    return null;
  },
  SupportChannels: { Telegram: 'telegram', Mattermost: 'mattermost' },
}));

jest.mock('react-native-device-info', () => ({
  getReadableVersion: () => '2.3.4',
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      support: {
        joinTheCommunity: () => 'Join the community',
        defaultSupportMessage: (args: { os: string; version: string; bankName: string }) =>
          mockSupportMessage(args),
        defaultEmailSubject: (args: { bankName: string }) => mockEmailSubject(args),
      },
    },
  }),
}));

const rowMock = SettingsRow as unknown as jest.Mock;
const lastRowProps = () => rowMock.mock.calls[rowMock.mock.calls.length - 1][0];

describe('JoinCommunitySetting', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockIsIos = false;
  });

  it('renders the community row and a hidden contact modal for Telegram and Mattermost', async () => {
    await render(<JoinCommunitySetting />);

    expect(lastRowProps()).toEqual(
      expect.objectContaining({ title: 'Join the community', leftGaloyIcon: 'people' }),
    );
    expect(mockContactModal).toHaveBeenLastCalledWith(
      expect.objectContaining({
        isVisible: false,
        messageBody: 'Blink Android 2.3.4',
        messageSubject: 'Blink help',
        supportChannels: ['telegram', 'mattermost'],
      }),
    );
    expect(mockEmailSubject).toHaveBeenCalledWith({ bankName: 'Blink' });
  });

  it('names iOS in the support message on iOS', async () => {
    mockIsIos = true;

    await render(<JoinCommunitySetting />);

    expect(mockSupportMessage).toHaveBeenCalledWith({
      os: 'iOS',
      version: '2.3.4',
      bankName: 'Blink',
    });
    expect(mockContactModal).toHaveBeenLastCalledWith(
      expect.objectContaining({ messageBody: 'Blink iOS 2.3.4' }),
    );
  });

  it('opens the modal from the row and closes it from the modal', async () => {
    await render(<JoinCommunitySetting />);

    await act(() => lastRowProps().action());
    expect(mockContactModal).toHaveBeenLastCalledWith(expect.objectContaining({ isVisible: true }));

    const { toggleModal } = mockContactModal.mock.calls[
      mockContactModal.mock.calls.length - 1
    ][0] as { toggleModal: () => void };
    await act(() => toggleModal());
    expect(mockContactModal).toHaveBeenLastCalledWith(
      expect.objectContaining({ isVisible: false }),
    );
  });
});
