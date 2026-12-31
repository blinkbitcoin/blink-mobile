import { HideAmountContextProvider, useHideAmount } from '@app/graphql/hide-amount-context';
import { render, screen } from '@testing-library/react-native';
import type React from 'react';
import { useEffect } from 'react';
import { Text } from 'react-native';

let captured: ReturnType<typeof useHideAmount> | null = null;

const Consumer: React.FC = () => {
  const context = useHideAmount();
  useEffect(() => {
    captured = context;
  });
  return <Text>{context.hideAmount ? 'hidden' : 'shown'}</Text>;
};

beforeEach(() => {
  captured = null;
});

describe('useHideAmount', () => {
  it('defaults to showing amounts outside a provider', async () => {
    await render(<Consumer />);

    expect(screen.getByText('shown')).toBeTruthy();
    expect(captured?.hideAmount).toBe(false);
  });

  it('defaults to a toggle that does nothing', async () => {
    await render(<Consumer />);

    expect(captured?.toggleHideAmount()).toBeUndefined();
    expect(screen.getByText('shown')).toBeTruthy();
  });

  it('returns the value given by the provider', async () => {
    const toggleHideAmount = jest.fn();

    await render(
      <HideAmountContextProvider value={{ hideAmount: true, toggleHideAmount }}>
        <Consumer />
      </HideAmountContextProvider>,
    );

    expect(screen.getByText('hidden')).toBeTruthy();
    captured?.toggleHideAmount();
    expect(toggleHideAmount).toHaveBeenCalledTimes(1);
  });
});
