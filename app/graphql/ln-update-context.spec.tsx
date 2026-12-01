import { LnUpdateHashPaidProvider, useLnUpdateHashPaid } from '@app/graphql/ln-update-context';
import { render, screen } from '@testing-library/react-native';
import type React from 'react';
import { Text } from 'react-native';

const PaidHash: React.FC = () => <Text testID="hash">{`[${useLnUpdateHashPaid()}]`}</Text>;

describe('useLnUpdateHashPaid', () => {
  it('is an empty string outside a provider', () => {
    render(<PaidHash />);
    expect(screen.getByTestId('hash')).toHaveTextContent('[]');
  });

  it('reads the payment hash the provider holds', () => {
    render(
      <LnUpdateHashPaidProvider value="abc123">
        <PaidHash />
      </LnUpdateHashPaidProvider>,
    );
    expect(screen.getByTestId('hash')).toHaveTextContent('[abc123]');
  });

  it('follows the provider when the paid hash changes', () => {
    const { rerender } = render(
      <LnUpdateHashPaidProvider value="first">
        <PaidHash />
      </LnUpdateHashPaidProvider>,
    );
    rerender(
      <LnUpdateHashPaidProvider value="second">
        <PaidHash />
      </LnUpdateHashPaidProvider>,
    );
    expect(screen.getByTestId('hash')).toHaveTextContent('[second]');
  });
});
