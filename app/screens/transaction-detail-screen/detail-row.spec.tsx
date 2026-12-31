import { fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { DetailCard, DetailRow } from './detail-row';

jest.mock('@rn-vui/themed', () =>
  jest.requireActual('../../../__tests__/helpers/transaction-detail-mocks').mockThemedText(),
);

const INVOICE = 'lnbcrt10u1p5abcdefghijklmnopqrstuvwxyz0123456789';

describe('DetailRow', () => {
  it('shows the label and value, and is not pressable without a copy', async () => {
    await render(<DetailRow testID="fee" label="Send fee" value="5 SAT" />);

    expect(screen.getByText('Send fee')).toBeTruthy();
    expect(screen.getByText('5 SAT')).toBeTruthy();
    expect(screen.getByTestId('fee').props.accessibilityRole).toBeUndefined();
  });

  it('copies when the row is tapped', async () => {
    const onCopy = jest.fn();
    await render(<DetailRow testID="hash" label="Hash" value="abc" onCopy={onCopy} />);

    await fireEvent.press(screen.getByTestId('hash'));

    expect(onCopy).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('hash').props.accessibilityRole).toBe('button');
  });

  it('cuts a technical value in the middle once its width is known', async () => {
    await render(<DetailRow testID="payment-request" label="Invoice" value={INVOICE} technical />);

    expect(screen.getByText(INVOICE)).toBeTruthy();

    await fireEvent(screen.getByText(INVOICE), 'layout', {
      nativeEvent: { layout: { width: 72, height: 16, x: 0, y: 0 } },
    });

    expect(screen.queryByText(INVOICE)).toBeNull();
    expect(screen.getByText(/…/).props.numberOfLines).toBe(1);
  });

  it('shows an element value as it is', async () => {
    await render(
      <DetailRow testID="status" label="Status" value={<Text>Pending</Text>} technical />,
    );

    expect(screen.getByText('Pending')).toBeTruthy();
  });
});

describe('DetailCard', () => {
  it('renders its rows', async () => {
    await render(
      <DetailCard>
        <DetailRow testID="a" label="A" value="1" />
        <DetailRow testID="b" label="B" value="2" />
      </DetailCard>,
    );

    expect(screen.getByTestId('a')).toBeTruthy();
    expect(screen.getByTestId('b')).toBeTruthy();
  });
});
