import { render } from '@testing-library/react-native';
import type React from 'react';
import { Dimensions, StyleSheet } from 'react-native';
import type { TestInstance as ReactTestInstance } from 'test-renderer';

import { TransactionReceipt } from './transaction-receipt';

// Keeps the capture's style, which the shared mock drops
jest.mock('react-native-view-shot', () => {
  const { View: MockView } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: ({ children, style }: { children: React.ReactNode; style: object }) => (
      <MockView testID="receipt-shot" style={style}>
        {children}
      </MockView>
    ),
  };
});

jest.mock('@rn-vui/themed', () =>
  jest.requireActual('../../../__tests__/helpers/transaction-detail-mocks').mockThemedText(),
);
jest.mock('@app/i18n/i18n-react', () =>
  jest
    .requireActual('../../../__tests__/helpers/transaction-detail-mocks')
    .mockI18n({ 'common.blinkUser': 'Blink user' }),
);

let mockUsername: string | null;
jest.mock('@app/hooks/use-own-username', () => ({
  useOwnUsername: () => mockUsername,
}));

const mockPaymentDetails = jest.fn();
const mockNote = jest.fn();
jest.mock('@app/screens/send-bitcoin-screen/send-bitcoin-completed-screen', () => ({
  PaymentDetailsSection: (props: Record<string, unknown>) => {
    mockPaymentDetails(props);
    return null;
  },
  NoteSection: (props: Record<string, unknown>) => {
    mockNote(props);
    return null;
  },
}));

const receipt = {
  currencyAmount: '$1.00',
  satAmount: '1,000 SAT',
  counterParty: 'alice',
  createdAt: 1_700_000_000,
  paymentType: 'intraledger' as const,
};

describe('TransactionReceipt', () => {
  beforeEach(() => {
    mockUsername = 'bob';
    mockPaymentDetails.mockClear();
    mockNote.mockClear();
  });

  it('shows a send from the own username to the other side', async () => {
    await render(<TransactionReceipt {...receipt} isReceive={false} note="lunch" />);

    expect(mockPaymentDetails).toHaveBeenLastCalledWith(
      expect.objectContaining({
        currencyAmount: '$1.00',
        satAmount: '1,000 SAT',
        usernameTitle: 'bob',
        destination: 'alice',
      }),
    );
    expect(mockNote).toHaveBeenLastCalledWith(expect.objectContaining({ noteMessage: 'lunch' }));
  });

  it('shows a receive from the other side to the own username', async () => {
    await render(<TransactionReceipt {...receipt} isReceive />);

    expect(mockPaymentDetails).toHaveBeenLastCalledWith(
      expect.objectContaining({ usernameTitle: 'alice', destination: 'bob' }),
    );
    expect(mockNote).toHaveBeenLastCalledWith(expect.objectContaining({ noteMessage: '' }));
  });

  it('stands in "Blink user" for an account without a username', async () => {
    mockUsername = null;
    await render(<TransactionReceipt {...receipt} counterParty={undefined} isReceive />);

    expect(mockPaymentDetails).toHaveBeenLastCalledWith(
      expect.objectContaining({ usernameTitle: '', destination: 'Blink user' }),
    );
  });

  // The capture is the logo and the cards, not a screen of black under them
  it('is cut to its content: screen wide, no screen height, 10 above the logo, 20 below', async () => {
    const { getByTestId } = await render(<TransactionReceipt {...receipt} isReceive={false} />);

    const shot = getByTestId('receipt-shot');
    const shotStyle = StyleSheet.flatten(shot.props.style);
    expect(shotStyle.width).toBe(Dimensions.get('window').width);
    expect(shotStyle.height).toBeUndefined();

    // The last card's own 12 bottom margin plus this 8 makes the 20 below it
    const content = shot.children[0] as ReactTestInstance;
    const contentStyle = StyleSheet.flatten(content.props.style);
    expect(contentStyle).toEqual(expect.objectContaining({ paddingTop: 10, paddingBottom: 8 }));
  });
});
