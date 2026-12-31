import { render } from '@testing-library/react-native';

import { TransactionReceipt } from './transaction-receipt';

jest.mock('@rn-vui/themed', () =>
  jest.requireActual('../../../__tests__/helpers/transaction-detail-mocks').mockThemedText(),
);
jest.mock('@app/i18n/i18n-react', () =>
  jest
    .requireActual('../../../__tests__/helpers/transaction-detail-mocks')
    .mockI18n({ 'common.blinkUser': 'Blink user' }),
);

let mockUsername: string | undefined;
jest.mock('@app/graphql/generated', () => ({
  useSettingsScreenQuery: () => ({ data: { me: { username: mockUsername } } }),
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
    mockUsername = undefined;
    await render(<TransactionReceipt {...receipt} counterParty={undefined} isReceive />);

    expect(mockPaymentDetails).toHaveBeenLastCalledWith(
      expect.objectContaining({ usernameTitle: '', destination: 'Blink user' }),
    );
  });
});
