import TypesafeI18n from '@app/i18n/i18n-react';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type React from 'react';

jest.mock('react-native-modal', () => jest.requireActual('@mocks/react-native-modal-mock'));

const mockCopyToClipboard = jest.fn();

jest.mock('@app/hooks', () => ({
  useClipboard: () => ({ copyToClipboard: mockCopyToClipboard }),
  useAppConfig: () => ({
    appConfig: { galoyInstance: { name: 'TestBank', lnAddressHostname: 'blink.sv' } },
  }),
}));

let mockIsAuthed = true;

jest.mock('@app/graphql/is-authed-context', () => ({
  useIsAuthed: () => mockIsAuthed,
}));

const mockUseAddressScreenQuery = jest.fn();

jest.mock('@app/graphql/generated', () => ({
  useAddressScreenQuery: (...args: readonly unknown[]) => mockUseAddressScreenQuery(...args),
}));

jest.mock('@app/components/screen', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    Screen: ({ children }: { children: React.ReactNode }) => <View>{children}</View>,
  };
});

import { GaloyAddressScreen } from '@app/screens/galoy-address-screen';

loadLocale('en');

const renderScreen = async () =>
  render(
    <ThemeProvider>
      <TypesafeI18n locale="en">
        <GaloyAddressScreen />
      </TypesafeI18n>
    </ThemeProvider>,
  );

const withUsername = (username: string | null) =>
  mockUseAddressScreenQuery.mockReturnValue({
    data: { me: { id: 'user-id', username } },
  });

describe('GaloyAddressScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockIsAuthed = true;
  });

  it('queries the username from cache first while authed', async () => {
    withUsername('alice');
    await renderScreen();

    expect(mockUseAddressScreenQuery).toHaveBeenCalledWith({
      fetchPolicy: 'cache-first',
      skip: false,
    });
  });

  it('skips the query and shows no addresses when not authed', async () => {
    mockIsAuthed = false;
    mockUseAddressScreenQuery.mockReturnValue({ data: undefined });
    await renderScreen();

    expect(mockUseAddressScreenQuery).toHaveBeenCalledWith({
      fetchPolicy: 'cache-first',
      skip: true,
    });
    expect(screen.queryByText('Receive payment by using:')).toBeNull();
    expect(screen.queryByText('How to use it?')).toBeNull();
  });

  it('shows no addresses when the account has no username', async () => {
    withUsername(null);
    await renderScreen();

    expect(screen.queryByText('Receive payment by using:')).toBeNull();
    expect(screen.queryByText('Your Lightning address')).toBeNull();
  });

  it('lists the lightning address, cash register and paycode for the username', async () => {
    withUsername('alice');
    await renderScreen();

    expect(screen.getByText('Receive payment by using:')).toBeTruthy();
    expect(screen.getByText('Your Lightning address')).toBeTruthy();
    expect(screen.getByText('alice@blink.sv')).toBeTruthy();
    expect(screen.getByText('Your Lightning Cash Register')).toBeTruthy();
    expect(screen.getByText('terminal.blinkbtc.com/alice')).toBeTruthy();
    expect(screen.getByText('Your Paycode')).toBeTruthy();
    expect(screen.getByText('terminal.blinkbtc.com/alice/print')).toBeTruthy();
    // Only the cash register and paycode rows offer opening in a browser
    expect(screen.getAllByTestId('icon-globe')).toHaveLength(2);
  });

  it('passes each address type to its copy action', async () => {
    withUsername('alice');
    await renderScreen();

    const copyIcons = screen.getAllByTestId('icon-copy-paste');
    for (const icon of copyIcons) {
      await fireEvent.press(icon);
    }

    expect(mockCopyToClipboard.mock.calls).toEqual([
      [{ content: 'alice@blink.sv', message: 'Copied Lightning address to clipboard' }],
      [
        {
          content: 'https://terminal.blinkbtc.com/alice',
          message: 'Copied Cash Register Link to clipboard',
        },
      ],
      [
        {
          content: 'https://terminal.blinkbtc.com/alice/print',
          message: 'Copied Paycode to clipboard',
        },
      ],
    ]);
  });

  it.each([
    [0, 'How to use a Lightning address'],
    [1, 'How to use your Cash Register'],
    [2, 'How to use your Paycode'],
  ])('opens and closes explainer %i from its help link', async (index, modalTitle) => {
    withUsername('alice');
    await renderScreen();

    expect(screen.queryByText(modalTitle)).toBeNull();

    await fireEvent.press(screen.getAllByText('How to use it?')[index]);
    expect(screen.getByText(modalTitle)).toBeTruthy();
    expect(screen.getAllByTestId('modal')).toHaveLength(1);

    await fireEvent.press(screen.getByTestId('icon-close'));
    expect(screen.queryByText(modalTitle)).toBeNull();
    expect(screen.queryByTestId('modal')).toBeNull();
  });
});
