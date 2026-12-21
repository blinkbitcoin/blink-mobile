import { FieldWithEvent } from '@app/components/success-action/field-with-icon';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type React from 'react';
import { Linking, StyleSheet } from 'react-native';

jest.mock('@rn-vui/themed', () => {
  const ReactNs = jest.requireActual<typeof import('react')>('react');
  const colors = { textMuted: '#999', textOnBackground: '#000', accent: '#fc5805' };
  const Text = ({ children, ...props }: { children: React.ReactNode }) =>
    ReactNs.createElement('Text', props, children);
  return {
    makeStyles: (fn: (...args: unknown[]) => Record<string, object>) => (props?: unknown) =>
      fn({ colors }, props ?? {}),
    Text,
  };
});

jest.mock('@app/i18n/i18n-react', () => {
  const sync = jest.requireActual<typeof import('@app/i18n/i18n-util.sync')>(
    '@app/i18n/i18n-util.sync',
  );
  const util = jest.requireActual<typeof import('@app/i18n/i18n-util')>('@app/i18n/i18n-util');
  sync.loadLocale('en');
  const LL = util.i18nObject('en');
  return { useI18nContext: () => ({ LL, locale: 'en' }) };
});

const LINK_TEST_ID = 'Open Link';

const flatStyle = (style: unknown) => StyleSheet.flatten(style as never) ?? {};

describe('FieldWithEvent', () => {
  let openURL: jest.SpyInstance;

  beforeEach(() => {
    openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  });

  afterEach(() => {
    openURL.mockRestore();
  });

  it('renders the title and a plain value without a link or sub value', async () => {
    await render(<FieldWithEvent title="Message" value="Thanks for your payment" />);

    expect(screen.getByText('Message')).toBeTruthy();
    const value = screen.getByText('Thanks for your payment');
    expect(flatStyle(value.props.style)).toEqual({ color: '#000', textAlign: 'right' });
    expect(screen.queryByTestId(LINK_TEST_ID)).toBeNull();
    expect(screen.queryByText(/^\(/)).toBeNull();
  });

  it('splits a URL out of the value into a pressable link', async () => {
    await render(<FieldWithEvent title="Url" value="Your receipt: https://example.com/r/1" />);

    expect(screen.getByText('Your receipt:')).toBeTruthy();
    const link = screen.getByTestId(LINK_TEST_ID);
    expect(link.props.children).toBe('https://example.com/r/1');
    expect(link.props.accessibilityLabel).toBe(LINK_TEST_ID);
    expect(flatStyle(link.props.style)).toMatchObject({ color: '#fc5805' });

    await fireEvent.press(link);

    expect(openURL).toHaveBeenCalledWith('https://example.com/r/1');
  });

  it('keeps the inner double space when the URL sits mid-sentence', async () => {
    await render(<FieldWithEvent title="Url" value="Open https://example.com now" />);

    // Only the ends are trimmed, so the gap left by the URL stays doubled
    expect(screen.getByText('Open  now')).toBeTruthy();
    expect(screen.getByTestId(LINK_TEST_ID).props.children).toBe('https://example.com');
  });

  it('matches http and upper-case schemes and only links the first URL', async () => {
    await render(
      <FieldWithEvent title="Url" value="HTTP://first.example and http://second.example" />,
    );

    expect(screen.getByTestId(LINK_TEST_ID).props.children).toBe('HTTP://first.example');
    expect(screen.getByText('and http://second.example')).toBeTruthy();
  });

  it('renders only the link when the value is just a URL', async () => {
    const { toJSON } = await render(<FieldWithEvent title="Url" value="https://example.com" />);

    expect(screen.getByTestId(LINK_TEST_ID).props.children).toBe('https://example.com');
    // Title and link are the only Text nodes; the empty remainder renders no Text
    expect(JSON.stringify(toJSON()).match(/"type":"Text"/g)).toHaveLength(2);
  });

  it('renders the sub value in parentheses', async () => {
    await render(<FieldWithEvent title="Amount" value="1,000 sats" subValue="$0.50" />);

    const subValue = screen.getByText('($0.50)');
    expect(flatStyle(subValue.props.style)).toMatchObject({ marginTop: 2 });
  });

  it('does not render an empty sub value', async () => {
    await render(<FieldWithEvent title="Amount" value="1,000 sats" subValue="" />);

    expect(screen.queryByText('()')).toBeNull();
  });
});
