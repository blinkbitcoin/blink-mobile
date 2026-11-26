import type { WalletCurrency } from '@app/graphql/generated';
import { light } from '@app/rne-theme/colors';
import theme from '@app/rne-theme/theme';
import type { PaymentDetail } from '@app/screens/send-bitcoin-screen/payment-details/index.types';
import {
  SEND_REVIEW_COPY_TEST_ID,
  SEND_REVIEW_DESTINATION_TEST_ID,
  SendReviewDestination,
} from '@app/screens/send-bitcoin-screen/review/send-review-destination';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

jest.mock('@app/hooks', () => ({
  useAppConfig: () => ({
    appConfig: { blinkInstance: { lnAddressHostname: 'blink.sv' } },
  }),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      SendBitcoinScreen: { destination: () => 'Destination' },
      Accessibility: { copy: () => 'Copy' },
      common: {
        intraledger: () => 'Intraledger',
        onchain: () => 'Onchain',
        lightning: () => 'Lightning',
        spark: () => 'Spark',
      },
    },
  }),
}));

type PaymentType = PaymentDetail<WalletCurrency>['paymentType'];

const renderDestination = (
  paymentType: PaymentType,
  destination = 'andrejstack',
  onCopy = jest.fn(),
) =>
  render(
    <ThemeProvider theme={theme}>
      <SendReviewDestination destination={destination} paymentType={paymentType} onCopy={onCopy} />
    </ThemeProvider>,
  );

describe('SendReviewDestination', () => {
  const titles: [PaymentType, string][] = [
    ['intraledger', 'Destination - Intraledger'],
    ['onchain', 'Destination - Onchain'],
    ['lightning', 'Destination - Lightning'],
    ['lnurl', 'Destination - Lightning'],
    // Self-custodial Spark sends reach review with a "spark" type the shared union omits.
    ['spark' as PaymentType, 'Destination - Spark'],
  ];

  titles.forEach(([paymentType, title]) => {
    it(`titles a ${paymentType} destination "${title}"`, async () => {
      await renderDestination(paymentType);

      expect(screen.getByText(title)).toBeTruthy();
    });
  });

  it('appends the host to a Blink username', async () => {
    await renderDestination('intraledger');

    expect(screen.getByTestId(SEND_REVIEW_DESTINATION_TEST_ID).props.children).toBe(
      'andrejstack@blink.sv',
    );
  });

  /** The field shortens it natively at its own width, so the text node gets it whole. */
  it('hands a raw address to the field whole, to shorten in the middle', async () => {
    const address = 'bc1pnu7735ce8vd9dknqyy2mnq0cq5g7yv8aqhmpyl6rnmgk0xz6qq9qtqasq6n3';
    await renderDestination('onchain', address);

    const value = screen.getByTestId(SEND_REVIEW_DESTINATION_TEST_ID);
    expect(value.props.children).toBe(address);
    expect(value.props.numberOfLines).toBe(1);
    expect(value.props.ellipsizeMode).toBe('middle');
  });

  it('draws the destination in the foreground colour', async () => {
    await renderDestination('intraledger');

    expect(
      StyleSheet.flatten(screen.getByTestId(SEND_REVIEW_DESTINATION_TEST_ID).props.style).color,
    ).toBe(light.black);
  });

  /** The whole field copies, not only the icon. */
  it('copies when the field itself is pressed', async () => {
    const onCopy = jest.fn();
    await renderDestination('intraledger', 'andrejstack', onCopy);

    const field = screen.getByTestId(SEND_REVIEW_COPY_TEST_ID);
    expect(within(field).getByTestId(SEND_REVIEW_DESTINATION_TEST_ID)).toBeTruthy();
    expect(within(field).getByTestId('icon-copy-paste')).toBeTruthy();

    await fireEvent.press(field);

    expect(onCopy).toHaveBeenCalledTimes(1);
  });

  /** What the sender reads is what they paste: a username copies with its host. */
  it.each([
    ['intraledger', 'andrejstack', 'andrejstack@blink.sv'],
    [
      'onchain',
      'bc1q6pwejxkd0gfr2m7fvs4yh3nh5ul7zc8smg9fq4aw',
      'bc1q6pwejxkd0gfr2m7fvs4yh3nh5ul7zc8smg9fq4aw',
    ],
  ] as const)('copies the %s destination as the field shows it', async (type, raw, shown) => {
    const onCopy = jest.fn();
    await renderDestination(type, raw, onCopy);

    expect(screen.getByTestId(SEND_REVIEW_DESTINATION_TEST_ID).props.children).toBe(shown);
    await fireEvent.press(screen.getByTestId(SEND_REVIEW_COPY_TEST_ID));

    expect(onCopy).toHaveBeenCalledWith(shown);
  });

  it('tells a screen reader that the field copies the destination', async () => {
    await renderDestination('lightning', 'alice@blink.sv');

    expect(screen.getByTestId(SEND_REVIEW_COPY_TEST_ID).props.accessibilityHint).toBe('Copy');
  });
});
