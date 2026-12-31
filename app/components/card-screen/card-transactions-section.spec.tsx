import type { IconNamesType } from '@app/components/atomic/blink-icon';
import { CardTransactionsSection } from '@app/components/card-screen/card-transactions-section';
import { render } from '@testing-library/react-native';
import type React from 'react';
import { Text as RNText } from 'react-native';

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      CardFlow: {
        CardDashboard: {
          transactionsTitle: () => 'Transactions',
          emptyTransactions: () => 'No transactions yet',
        },
        TransactionStatus: {
          pending: () => 'Pending',
          completed: () => 'Completed',
          declined: () => 'Declined',
          reversed: () => 'Reversed',
        },
      },
    },
  }),
}));

jest.mock('@rn-vui/themed', () => ({
  Text: (props: React.ComponentProps<typeof RNText>) => <RNText {...props} />,
  useTheme: () => ({
    theme: {
      colors: {
        accent: '#F7931A',
        textMuted: '#999999',
        success: '#00AA00',
        error: '#FF0000',
        staticBrandOrange: '#FF8C00',
        textOnBackground: '#000000',
        textSecondary: '#666666',
        neutral: '#E0E0E0',
        surfaceInteractive: '#F5F5F5',
      },
    },
  }),
  makeStyles: () => () => ({
    container: {},
    header: {},
    emptyText: {},
    groupContainer: {},
    dateLabel: {},
    transactionsList: {},
    iconContainer: {},
    detailsColumn: {},
    merchantName: {},
    timeAgo: {},
    amountColumn: {},
    amount: {},
    status: {},
  }),
}));

type TransactionStatus = 'pending' | 'completed';

type TransactionDetails = {
  transactionId: string;
  cardUsed: string;
  paymentMethod: string;
  time: string;
  merchant: string;
  category: string;
  location: string;
  mccCode: string;
  bitcoinRate: string;
  bitcoinSpent: string;
  conversionFee: string;
};

type Transaction = {
  id: string;
  icon: IconNamesType;
  merchantName: string;
  timeAgo: string;
  amount: string;
  status: TransactionStatus;
  details: TransactionDetails;
};

type TransactionGroup = {
  date: string;
  transactions: Transaction[];
};

const createMockDetails = (): TransactionDetails => ({
  transactionId: 'TXN-TEST-001',
  cardUsed: 'Visa •••• 4242',
  paymentMethod: 'Contactless',
  time: 'Jan 30, 10:00 AM',
  merchant: 'Test Merchant',
  category: 'Shopping',
  location: 'Test Location',
  mccCode: '5411',
  bitcoinRate: '$100,000.00',
  bitcoinSpent: '10,000 SAT',
  conversionFee: '$0.00',
});

const renderWithProviders = async (component: React.ReactElement) => {
  return render(component);
};

describe('CardTransactionsSection', () => {
  const mockTransactionGroups: TransactionGroup[] = [
    {
      date: 'Today',
      transactions: [
        {
          id: '1',
          icon: 'storefront',
          merchantName: 'Starbucks',
          timeAgo: '2 minutes ago',
          amount: '-$5.75',
          status: 'pending',
          details: createMockDetails(),
        },
        {
          id: '2',
          icon: 'storefront',
          merchantName: 'Amazon',
          timeAgo: '1 hour ago',
          amount: '-$24.99',
          status: 'completed',
          details: createMockDetails(),
        },
      ],
    },
    {
      date: 'Yesterday',
      transactions: [
        {
          id: '3',
          icon: 'storefront',
          merchantName: 'Netflix',
          timeAgo: '18 hours ago',
          amount: '-$15.99',
          status: 'completed',
          details: createMockDetails(),
        },
      ],
    },
  ];

  describe('rendering with transactions', () => {
    it('renders without crashing', async () => {
      const { toJSON } = await renderWithProviders(
        <CardTransactionsSection groups={mockTransactionGroups} />,
      );

      expect(toJSON()).toBeTruthy();
    });

    it('displays the transactions title', async () => {
      const { getByText } = await renderWithProviders(
        <CardTransactionsSection groups={mockTransactionGroups} />,
      );

      expect(getByText('Transactions')).toBeTruthy();
    });

    it('displays date group labels', async () => {
      const { getByText } = await renderWithProviders(
        <CardTransactionsSection groups={mockTransactionGroups} />,
      );

      expect(getByText('Today')).toBeTruthy();
      expect(getByText('Yesterday')).toBeTruthy();
    });

    it('displays all transaction merchant names', async () => {
      const { getByText } = await renderWithProviders(
        <CardTransactionsSection groups={mockTransactionGroups} />,
      );

      expect(getByText('Starbucks')).toBeTruthy();
      expect(getByText('Amazon')).toBeTruthy();
      expect(getByText('Netflix')).toBeTruthy();
    });

    it('displays all transaction amounts', async () => {
      const { getByText } = await renderWithProviders(
        <CardTransactionsSection groups={mockTransactionGroups} />,
      );

      expect(getByText('-$5.75')).toBeTruthy();
      expect(getByText('-$24.99')).toBeTruthy();
      expect(getByText('-$15.99')).toBeTruthy();
    });

    it('displays all transaction time ago values', async () => {
      const { getByText } = await renderWithProviders(
        <CardTransactionsSection groups={mockTransactionGroups} />,
      );

      expect(getByText('2 minutes ago')).toBeTruthy();
      expect(getByText('1 hour ago')).toBeTruthy();
      expect(getByText('18 hours ago')).toBeTruthy();
    });

    it('displays transaction statuses', async () => {
      const { getAllByText, getByText } = await renderWithProviders(
        <CardTransactionsSection groups={mockTransactionGroups} />,
      );

      expect(getByText('Pending')).toBeTruthy();
      expect(getAllByText('Completed')).toHaveLength(2);
    });
  });

  describe('rendering with empty transactions', () => {
    it('renders without crashing when groups array is empty', async () => {
      const { toJSON } = await renderWithProviders(<CardTransactionsSection groups={[]} />);

      expect(toJSON()).toBeTruthy();
    });

    it('displays the transactions title when empty', async () => {
      const { getByText } = await renderWithProviders(<CardTransactionsSection groups={[]} />);

      expect(getByText('Transactions')).toBeTruthy();
    });

    it('displays empty state message when no transactions', async () => {
      const { getByText } = await renderWithProviders(<CardTransactionsSection groups={[]} />);

      expect(getByText('No transactions yet')).toBeTruthy();
    });

    it('does not display date labels when empty', async () => {
      const { queryByText } = await renderWithProviders(<CardTransactionsSection groups={[]} />);

      expect(queryByText('Today')).toBeNull();
      expect(queryByText('Yesterday')).toBeNull();
    });
  });

  describe('rendering with single group', () => {
    const singleGroupTransactions: TransactionGroup[] = [
      {
        date: 'Today',
        transactions: [
          {
            id: '1',
            icon: 'storefront',
            merchantName: 'Coffee Shop',
            timeAgo: 'just now',
            amount: '-$4.50',
            status: 'pending',
            details: createMockDetails(),
          },
        ],
      },
    ];

    it('renders single group correctly', async () => {
      const { getByText, queryByText } = await renderWithProviders(
        <CardTransactionsSection groups={singleGroupTransactions} />,
      );

      expect(getByText('Today')).toBeTruthy();
      expect(getByText('Coffee Shop')).toBeTruthy();
      expect(queryByText('Yesterday')).toBeNull();
    });
  });

  describe('rendering with multiple transactions in one group', () => {
    const multipleTransactionsGroup: TransactionGroup[] = [
      {
        date: 'Today',
        transactions: [
          {
            id: '1',
            icon: 'storefront',
            merchantName: 'Store A',
            timeAgo: '1 min ago',
            amount: '-$10.00',
            status: 'pending',
            details: createMockDetails(),
          },
          {
            id: '2',
            icon: 'storefront',
            merchantName: 'Store B',
            timeAgo: '5 min ago',
            amount: '-$20.00',
            status: 'pending',
            details: createMockDetails(),
          },
          {
            id: '3',
            icon: 'storefront',
            merchantName: 'Store C',
            timeAgo: '10 min ago',
            amount: '-$30.00',
            status: 'completed',
            details: createMockDetails(),
          },
          {
            id: '4',
            icon: 'storefront',
            merchantName: 'Store D',
            timeAgo: '15 min ago',
            amount: '-$40.00',
            status: 'completed',
            details: createMockDetails(),
          },
        ],
      },
    ];

    it('renders all transactions in a single group', async () => {
      const { getByText } = await renderWithProviders(
        <CardTransactionsSection groups={multipleTransactionsGroup} />,
      );

      expect(getByText('Store A')).toBeTruthy();
      expect(getByText('Store B')).toBeTruthy();
      expect(getByText('Store C')).toBeTruthy();
      expect(getByText('Store D')).toBeTruthy();
    });

    it('displays correct amounts for all transactions', async () => {
      const { getByText } = await renderWithProviders(
        <CardTransactionsSection groups={multipleTransactionsGroup} />,
      );

      expect(getByText('-$10.00')).toBeTruthy();
      expect(getByText('-$20.00')).toBeTruthy();
      expect(getByText('-$30.00')).toBeTruthy();
      expect(getByText('-$40.00')).toBeTruthy();
    });
  });

  describe('rendering with different date formats', () => {
    const differentDatesGroups: TransactionGroup[] = [
      {
        date: 'January 15, 2024',
        transactions: [
          {
            id: '1',
            icon: 'storefront',
            merchantName: 'Shop',
            timeAgo: '2 weeks ago',
            amount: '-$100.00',
            status: 'completed',
            details: createMockDetails(),
          },
        ],
      },
      {
        date: 'December 25, 2023',
        transactions: [
          {
            id: '2',
            icon: 'storefront',
            merchantName: 'Gift Store',
            timeAgo: '1 month ago',
            amount: '-$50.00',
            status: 'completed',
            details: createMockDetails(),
          },
        ],
      },
    ];

    it('displays custom date formats correctly', async () => {
      const { getByText } = await renderWithProviders(
        <CardTransactionsSection groups={differentDatesGroups} />,
      );

      expect(getByText('January 15, 2024')).toBeTruthy();
      expect(getByText('December 25, 2023')).toBeTruthy();
    });
  });
});
