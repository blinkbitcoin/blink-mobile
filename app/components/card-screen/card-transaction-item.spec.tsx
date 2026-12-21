import { CardTransactionItem } from '@app/components/card-screen/card-transaction-item';
import { render } from '@testing-library/react-native';
import type React from 'react';
import { Text as RNText } from 'react-native';

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      CardFlow: {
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
        textOnBackground: '#000000',
      },
    },
  }),
  makeStyles: () => () => ({
    container: {},
    iconContainer: {},
    detailsColumn: {},
    merchantName: {},
    timeAgo: {},
    amountColumn: {},
    amount: {},
    status: {},
  }),
}));

const renderWithProviders = async (component: React.ReactElement) => {
  return render(component);
};

describe('CardTransactionItem', () => {
  describe('rendering with pending status', () => {
    const pendingProps = {
      icon: 'storefront' as const,
      merchantName: 'Starbucks',
      timeAgo: '2 minutes ago',
      amount: '-$5.75',
      status: 'pending' as const,
    };

    it('renders without crashing', async () => {
      const { toJSON } = await renderWithProviders(<CardTransactionItem {...pendingProps} />);

      expect(toJSON()).toBeTruthy();
    });

    it('displays the merchant name', async () => {
      const { getByText } = await renderWithProviders(<CardTransactionItem {...pendingProps} />);

      expect(getByText('Starbucks')).toBeTruthy();
    });

    it('displays the time ago', async () => {
      const { getByText } = await renderWithProviders(<CardTransactionItem {...pendingProps} />);

      expect(getByText('2 minutes ago')).toBeTruthy();
    });

    it('displays the amount', async () => {
      const { getByText } = await renderWithProviders(<CardTransactionItem {...pendingProps} />);

      expect(getByText('-$5.75')).toBeTruthy();
    });

    it('displays pending status text', async () => {
      const { getByText } = await renderWithProviders(<CardTransactionItem {...pendingProps} />);

      expect(getByText('Pending')).toBeTruthy();
    });
  });

  it("shows the icon of the merchant's category", async () => {
    const { getByTestId } = await render(
      <CardTransactionItem
        icon="car"
        merchantName="Uber"
        timeAgo="1 hour ago"
        amount="-$12.00"
        status="completed"
      />,
    );

    expect(getByTestId('icon-car')).toBeTruthy();
  });

  describe('rendering with completed status', () => {
    const completedProps = {
      icon: 'storefront' as const,
      merchantName: 'Amazon',
      timeAgo: '1 hour ago',
      amount: '-$24.99',
      status: 'completed' as const,
    };

    it('renders without crashing', async () => {
      const { toJSON } = await renderWithProviders(<CardTransactionItem {...completedProps} />);

      expect(toJSON()).toBeTruthy();
    });

    it('displays the merchant name', async () => {
      const { getByText } = await renderWithProviders(<CardTransactionItem {...completedProps} />);

      expect(getByText('Amazon')).toBeTruthy();
    });

    it('displays the time ago', async () => {
      const { getByText } = await renderWithProviders(<CardTransactionItem {...completedProps} />);

      expect(getByText('1 hour ago')).toBeTruthy();
    });

    it('displays the amount', async () => {
      const { getByText } = await renderWithProviders(<CardTransactionItem {...completedProps} />);

      expect(getByText('-$24.99')).toBeTruthy();
    });

    it('displays completed status text', async () => {
      const { getByText } = await renderWithProviders(<CardTransactionItem {...completedProps} />);

      expect(getByText('Completed')).toBeTruthy();
    });
  });

  describe('rendering with various data', () => {
    it('renders with long merchant name', async () => {
      const { getByText } = await renderWithProviders(
        <CardTransactionItem
          icon="storefront"
          merchantName="SuperSelectos Mall Plaza Downtown Store"
          timeAgo="5 hours ago"
          amount="-$150.00"
          status="completed"
        />,
      );

      expect(getByText('SuperSelectos Mall Plaza Downtown Store')).toBeTruthy();
    });

    it('renders with small amount', async () => {
      const { getByText } = await renderWithProviders(
        <CardTransactionItem
          icon="storefront"
          merchantName="Coffee Shop"
          timeAgo="just now"
          amount="-$0.50"
          status="pending"
        />,
      );

      expect(getByText('-$0.50')).toBeTruthy();
    });

    it('renders with large amount', async () => {
      const { getByText } = await renderWithProviders(
        <CardTransactionItem
          icon="storefront"
          merchantName="Electronics Store"
          timeAgo="2 days ago"
          amount="-$1,299.99"
          status="completed"
        />,
      );

      expect(getByText('-$1,299.99')).toBeTruthy();
    });

    it('renders with different time formats', async () => {
      const { getByText } = await renderWithProviders(
        <CardTransactionItem
          icon="storefront"
          merchantName="Restaurant"
          timeAgo="Yesterday at 8:30 PM"
          amount="-$45.00"
          status="completed"
        />,
      );

      expect(getByText('Yesterday at 8:30 PM')).toBeTruthy();
    });
  });

  describe('status display', () => {
    it('shows Pending for pending transactions', async () => {
      const { getByText, queryByText } = await renderWithProviders(
        <CardTransactionItem
          icon="storefront"
          merchantName="Store"
          timeAgo="1 min ago"
          amount="-$10.00"
          status="pending"
        />,
      );

      expect(getByText('Pending')).toBeTruthy();
      expect(queryByText('Completed')).toBeNull();
    });

    it('shows Completed for completed transactions', async () => {
      const { getByText, queryByText } = await renderWithProviders(
        <CardTransactionItem
          icon="storefront"
          merchantName="Store"
          timeAgo="1 min ago"
          amount="-$10.00"
          status="completed"
        />,
      );

      expect(getByText('Completed')).toBeTruthy();
      expect(queryByText('Pending')).toBeNull();
    });
  });

  describe('content integrity', () => {
    it('displays all transaction details together', async () => {
      const { getByText } = await renderWithProviders(
        <CardTransactionItem
          icon="storefront"
          merchantName="Uber Eats"
          timeAgo="3 hours ago"
          amount="-$18.50"
          status="completed"
        />,
      );

      expect(getByText('Uber Eats')).toBeTruthy();
      expect(getByText('3 hours ago')).toBeTruthy();
      expect(getByText('-$18.50')).toBeTruthy();
      expect(getByText('Completed')).toBeTruthy();
    });
  });

  // Each status pins its token, so moving one to another live token fails here.
  describe('status colours', () => {
    const base = {
      icon: 'storefront' as const,
      merchantName: 'Starbucks',
      timeAgo: 'now',
      amount: '-$5.75',
    };

    it('shows pending in textMuted', async () => {
      const { getByText } = await render(<CardTransactionItem {...base} status="pending" />);
      expect(getByText('Pending')).toHaveStyle({ color: '#999999' });
    });

    it('shows completed in success', async () => {
      const { getByText } = await render(<CardTransactionItem {...base} status="completed" />);
      expect(getByText('Completed')).toHaveStyle({ color: '#00AA00' });
    });

    it('shows declined in error', async () => {
      const { getByText } = await render(<CardTransactionItem {...base} status="declined" />);
      expect(getByText('Declined')).toHaveStyle({ color: '#FF0000' });
    });

    it('shows reversed in accent', async () => {
      const { getByText } = await render(<CardTransactionItem {...base} status="reversed" />);
      expect(getByText('Reversed')).toHaveStyle({ color: '#F7931A' });
    });
  });
});
