import { fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';

import { AdvancedDetails, hasAdvancedDetails } from './advanced-details';

jest.mock('@rn-vui/themed', () =>
  jest.requireActual('../../../__tests__/helpers/transaction-detail-mocks').mockThemedText(),
);
jest.mock('@app/i18n/i18n-react', () =>
  jest.requireActual('../../../__tests__/helpers/transaction-detail-mocks').mockI18n({
    'common.advanced': 'Advanced',
    'common.paymentRequest': 'Payment request',
    'TransactionDetailScreen.hash': 'Hash',
    'TransactionDetailScreen.openInExplorer': 'Open in explorer',
    'TransactionDetailScreen.openInDecoder': 'Open in decoder',
  }),
);

describe('hasAdvancedDetails', () => {
  it('is false when only the explorer link is set', () => {
    expect(hasAdvancedDetails({ explorerUrl: 'https://mempool.space/tx/abc' })).toBe(false);
  });

  it('is true when any technical value is set', () => {
    expect(hasAdvancedDetails({ explorerUrl: '', paymentHash: 'abc' })).toBe(true);
  });
});

describe('AdvancedDetails', () => {
  beforeEach(() => {
    jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('starts folded and opens on Advanced', async () => {
    await render(<AdvancedDetails explorerUrl="" paymentHash="abc" onCopy={jest.fn()} />);

    const toggle = screen.getByTestId('advanced');
    expect(toggle.props.accessibilityState).toEqual({ expanded: false });
    expect(screen.queryByTestId('hash')).toBeNull();

    await fireEvent.press(toggle);

    expect(screen.getByTestId('advanced').props.accessibilityState).toEqual({ expanded: true });
    expect(screen.getByTestId('hash')).toBeTruthy();
  });

  it('shows only the rows that have a value, each copying its own', async () => {
    const onCopy = jest.fn();
    await render(
      <AdvancedDetails explorerUrl="" paymentHash="abc" internalId={null} onCopy={onCopy} />,
    );
    await fireEvent.press(screen.getByTestId('advanced'));

    expect(screen.queryByTestId('internal-id')).toBeNull();
    await fireEvent.press(screen.getByTestId('hash'));

    expect(onCopy).toHaveBeenCalledWith('Hash', 'abc');
  });

  it('opens the payment on its explorer when it has one', async () => {
    await render(
      <AdvancedDetails
        explorerUrl="https://mempool.space/tx/abc"
        transactionHash="abc"
        paymentRequest="lnbc1"
        onCopy={jest.fn()}
      />,
    );
    await fireEvent.press(screen.getByTestId('advanced'));

    expect(screen.queryByText('Open in decoder')).toBeNull();
    await fireEvent.press(screen.getByText('Open in explorer'));

    expect(Linking.openURL).toHaveBeenCalledWith('https://mempool.space/tx/abc');
  });

  it('opens the invoice in the decoder without an explorer link', async () => {
    await render(<AdvancedDetails explorerUrl="" paymentRequest="lnbc1" onCopy={jest.fn()} />);
    await fireEvent.press(screen.getByTestId('advanced'));

    await fireEvent.press(screen.getByText('Open in decoder'));

    expect(Linking.openURL).toHaveBeenCalledWith('https://dev.blink.sv/decode?invoice=lnbc1');
  });

  it('shows no link without an explorer link or an invoice', async () => {
    await render(<AdvancedDetails explorerUrl="" internalId="id-1" onCopy={jest.fn()} />);
    await fireEvent.press(screen.getByTestId('advanced'));

    expect(screen.queryByText('Open in explorer')).toBeNull();
    expect(screen.queryByText('Open in decoder')).toBeNull();
  });
});
