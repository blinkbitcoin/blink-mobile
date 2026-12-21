import TypesafeI18n from '@app/i18n/i18n-react';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type React from 'react';
import { Linking, Share } from 'react-native';

const mockCopyToClipboard = jest.fn();

jest.mock('@app/hooks', () => ({
  useClipboard: () => ({ copyToClipboard: mockCopyToClipboard }),
}));

import AddressComponent from '@app/screens/blink-address-screen/address-component';

loadLocale('en');

type Props = React.ComponentProps<typeof AddressComponent>;

const renderAddress = async (overrides: Partial<Props> = {}) =>
  render(
    <ThemeProvider>
      <TypesafeI18n locale="en">
        <AddressComponent
          address="alice@blink.sv"
          addressType="lightning"
          title="Your Lightning address"
          {...overrides}
        />
      </TypesafeI18n>
    </ThemeProvider>,
  );

describe('AddressComponent', () => {
  let openURLSpy: jest.SpyInstance;
  let shareSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    openURLSpy = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    shareSpy = jest.spyOn(Share, 'share').mockResolvedValue({
      action: 'sharedAction',
      activityType: undefined,
    });
  });

  afterEach(() => {
    openURLSpy.mockRestore();
    shareSpy.mockRestore();
  });

  it('renders the title, the help link and the address as given', async () => {
    await renderAddress();

    expect(screen.getByText('Your Lightning address')).toBeTruthy();
    expect(screen.getByText('How to use it?')).toBeTruthy();
    expect(screen.getByText('alice@blink.sv')).toBeTruthy();
    expect(screen.getByTestId('icon-question')).toBeTruthy();
  });

  it('strips the https scheme from the displayed address', async () => {
    await renderAddress({
      address: 'https://terminal.blinkbtc.com/alice',
      addressType: 'pos',
    });

    expect(screen.getByText('terminal.blinkbtc.com/alice')).toBeTruthy();
    expect(screen.queryByText('https://terminal.blinkbtc.com/alice')).toBeNull();
  });

  it('keeps an http address unchanged on display', async () => {
    // Looks off: http:// addresses enter the trim branch but only https:// is removed
    await renderAddress({ address: 'http://terminal.example/alice', addressType: 'pos' });

    expect(screen.getByText('http://terminal.example/alice')).toBeTruthy();
  });

  it('calls onToggleDescription when the help link is pressed', async () => {
    const onToggleDescription = jest.fn();
    await renderAddress({ onToggleDescription });

    await fireEvent.press(screen.getByText('How to use it?'));

    expect(onToggleDescription).toHaveBeenCalledTimes(1);
  });

  it('hides the globe icon unless useGlobeIcon is set', async () => {
    await renderAddress();

    expect(screen.queryByTestId('icon-globe')).toBeNull();
    expect(screen.getByTestId('icon-copy-paste')).toBeTruthy();
    expect(screen.getByTestId('icon-share')).toBeTruthy();
  });

  it('opens the full address in the browser when the globe icon is pressed', async () => {
    await renderAddress({
      address: 'https://terminal.blinkbtc.com/alice/print',
      addressType: 'paycode',
      useGlobeIcon: true,
    });

    await fireEvent.press(screen.getByTestId('icon-globe'));

    expect(openURLSpy).toHaveBeenCalledWith('https://terminal.blinkbtc.com/alice/print');
  });

  it.each([
    ['lightning', 'alice@blink.sv', 'Copied Lightning address to clipboard'],
    ['pos', 'https://terminal.blinkbtc.com/alice', 'Copied Cash Register Link to clipboard'],
    ['paycode', 'https://terminal.blinkbtc.com/alice/print', 'Copied Paycode to clipboard'],
  ] as const)(
    'copies the full %s address with its own message',
    async (addressType, address, message) => {
      await renderAddress({ addressType, address });

      await fireEvent.press(screen.getByTestId('icon-copy-paste'));

      expect(mockCopyToClipboard).toHaveBeenCalledWith({ content: address, message });
    },
  );

  it('shares the full address as both url and message', async () => {
    await renderAddress({ address: 'https://terminal.blinkbtc.com/alice', addressType: 'pos' });

    await fireEvent.press(screen.getByTestId('icon-share'));

    expect(shareSpy).toHaveBeenCalledWith({
      url: 'https://terminal.blinkbtc.com/alice',
      message: 'https://terminal.blinkbtc.com/alice',
    });
  });
});
