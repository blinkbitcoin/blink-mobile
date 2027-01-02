import { LnUpdateHashPaidProvider, useLnUpdateHashPaid } from '@app/graphql/ln-update-context';
import { render, screen } from '@testing-library/react-native';
import type React from 'react';
import { Text } from 'react-native';

const PaidHash: React.FC = () => <Text testID="hash">{`[${useLnUpdateHashPaid()}]`}</Text>;

describe('useLnUpdateHashPaid', () => {
  it('is an empty string outside a provider', async () => {
    await render(<PaidHash />);
    expect(screen.getByTestId('hash')).toHaveTextContent('[]');
  });

  it('reads the payment hash the provider holds', async () => {
    await render(
      <LnUpdateHashPaidProvider value="abc123">
        <PaidHash />
      </LnUpdateHashPaidProvider>,
    );
    expect(screen.getByTestId('hash')).toHaveTextContent('[abc123]');
  });

  it('follows the provider when the paid hash changes', async () => {
    const { rerender } = await render(
      <LnUpdateHashPaidProvider value="first">
        <PaidHash />
      </LnUpdateHashPaidProvider>,
    );
    await rerender(
      <LnUpdateHashPaidProvider value="second">
        <PaidHash />
      </LnUpdateHashPaidProvider>,
    );
    expect(screen.getByTestId('hash')).toHaveTextContent('[second]');
  });
});
