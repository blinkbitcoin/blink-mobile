import type React from 'react';
import { Text, View } from 'react-native';

import { render } from '@testing-library/react-native';

import { loadLocale } from '@app/i18n/i18n-util.sync';
import { TransactionReceipt } from '@app/screens/transaction-detail-screen/transaction-receipt';
import { PaymentType } from '@blinkbitcoin/blink-client';

import { ContextForScreen } from './helper';

jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useSettingsScreenQuery: () => ({ data: { me: { username: 'alice' } } }),
}));

jest.mock('react-native-view-shot', () => {
  const { View: MockView } = jest.requireActual('react-native');
  const ReactActual = jest.requireActual('react');
  return {
    __esModule: true,
    default: ReactActual.forwardRef(
      ({ children }: { children: React.ReactNode }, _ref: unknown) => (
        <MockView>{children}</MockView>
      ),
    ),
  };
});

// Each receipt field as one "Label: value" line, so a spec reads which line a value is on
jest.mock('@app/components/success-action', () => ({
  SuccessActionComponent: ({
    visible,
    title,
    text,
  }: {
    visible: boolean;
    title: string;
    text?: string;
  }) =>
    visible && text ? (
      <View>
        <Text>{`${title}: ${text}`}</Text>
      </View>
    ) : null,
}));

loadLocale('en');

const ADDRESS = 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq';

const base = {
  currencyAmount: '$1.00',
  satAmount: '1,000 SAT',
  createdAt: 1721800000,
};

const renderReceipt = async (props: React.ComponentProps<typeof TransactionReceipt>) =>
  await render(
    <ContextForScreen>
      <TransactionReceipt {...props} />
    </ContextForScreen>,
  );

// The receipt is the send receipt filled from a transaction. A send names its owner as
// Sender and the other side as Recipient; a receive swaps them, keeping the address or
// invoice the payer paid to on the other side of the owner.
describe('TransactionReceipt sender and recipient', () => {
  it('on a send: the owner is Sender and the other side is Recipient', async () => {
    const { findByText, queryByText } = await renderReceipt({
      ...base,
      isReceive: false,
      counterParty: 'bob',
      paymentType: PaymentType.Intraledger,
    });

    expect(await findByText('Sender: alice')).toBeTruthy();
    expect(queryByText('Recipient: bob')).toBeTruthy();
  });

  it('on an on-chain send: the address paid to is Recipient', async () => {
    const { findByText } = await renderReceipt({
      ...base,
      isReceive: false,
      counterParty: ADDRESS,
      paymentType: PaymentType.Onchain,
    });

    expect(await findByText(`Recipient: ${ADDRESS}`)).toBeTruthy();
  });

  it('on a receive: the other side is Sender and the owner is Recipient', async () => {
    const { findByText, queryByText } = await renderReceipt({
      ...base,
      isReceive: true,
      counterParty: 'bob',
      paymentType: PaymentType.Intraledger,
    });

    expect(await findByText('Sender: bob')).toBeTruthy();
    expect(queryByText('Recipient: alice')).toBeTruthy();
  });
});
