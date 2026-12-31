import { render } from '@testing-library/react-native';
import { Dimensions, StyleSheet } from 'react-native';
import type { TestInstance as ReactTestInstance } from 'test-renderer';

import { TransactionReceipt } from './transaction-receipt';

const mockReceipt = jest.fn();
jest.mock('@app/screens/send-bitcoin-screen/receipt', () => {
  const { View: MockView } = jest.requireActual('react-native');
  return {
    Receipt: (props: Record<string, unknown>) => {
      mockReceipt(props);
      return <MockView testID="receipt" />;
    },
  };
});

const receipt = {
  currencyAmount: '$1.00',
  satAmount: '1,000 SAT',
  counterParty: 'alice',
  createdAt: 1_700_000_000,
  paymentType: 'intraledger' as const,
};

describe('TransactionReceipt', () => {
  beforeEach(() => {
    mockReceipt.mockClear();
  });

  it('draws the shared receipt with the content it is given', async () => {
    await render(<TransactionReceipt {...receipt} isReceive message="lunch" />);

    expect(mockReceipt).toHaveBeenLastCalledWith(
      expect.objectContaining({ ...receipt, isReceive: true, message: 'lunch' }),
    );
  });

  // The capture is the receipt, not a screen of black under it
  it('sits off screen, screen wide and as tall as the receipt', async () => {
    const { getByTestId } = await render(<TransactionReceipt {...receipt} />);

    const frame = getByTestId('receipt').parent as ReactTestInstance;
    const style = StyleSheet.flatten(frame.props.style);
    expect(style).toEqual(
      expect.objectContaining({
        position: 'absolute',
        left: Dimensions.get('window').width,
        width: Dimensions.get('window').width,
      }),
    );
    expect(style.height).toBeUndefined();
  });
});
