import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import Clipboard from '@react-native-clipboard/clipboard';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { ContextForScreen } from '../../../__tests__/screens/helper';
import { Receipt, type ReceiptProps } from './receipt';

let mockOwnUsername: string | null;
jest.mock('@app/hooks/use-own-username', () => ({
  useOwnUsername: () => mockOwnUsername,
}));

const invoice =
  'lnbc250n1pnxyzpp5qqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqypqdq5xysxxatsyp3k7enxv4jsxqzpuaztrnwngzn3kdzw5hydlzf03qdgm2hdq27cqv3agm2awhz5se903vruatfhq77w3ls4evs3ch9zw97j25emudupq63nyw24cg27h2rspfj9srp';

const send: ReceiptProps = {
  currencyAmount: '$0.03',
  satAmount: '25 SAT',
  counterParty: 'alice',
  createdAt: 1747691078,
  paymentType: 'intraledger',
};

const renderReceipt = async (props: ReceiptProps) =>
  render(
    <ContextForScreen>
      <Receipt {...props} />
    </ContextForScreen>,
  );

/** The value on a row, read from its label: each row is the label then its value. */
const rowValue = (label: string) => {
  const labelNode = screen.getByText(label);
  const row = labelNode.parent?.parent;
  return screen
    .getAllByText(/.+/)
    .filter((node) => node !== labelNode && row && isInside(node, row))
    .map((node) => node.props.children)
    .join(' ');
};

const isInside = (node: { parent: unknown }, ancestor: unknown): boolean => {
  let current = node.parent as { parent: unknown } | null;
  while (current) {
    if (current === ancestor) return true;
    current = current.parent as { parent: unknown } | null;
  }
  return false;
};

describe('Receipt', () => {
  let LL: ReturnType<typeof i18nObject>;

  beforeEach(() => {
    jest.clearAllMocks();
    loadLocale('en');
    LL = i18nObject('en');
    mockOwnUsername = 'bob';
  });

  it('shows a send from the owner to where it went', async () => {
    await renderReceipt(send);

    expect(rowValue(LL.SendBitcoinScreen.sender())).toBe('bob');
    expect(rowValue(LL.SendBitcoinScreen.recipient())).toBe('alice');
  });

  it('shows "Blink User" for an owner without a username', async () => {
    mockOwnUsername = null;
    await renderReceipt(send);

    expect(rowValue(LL.SendBitcoinScreen.sender())).toBe(LL.common.blinkUser());
  });

  it('shows a Blink receive from the payer to the owner', async () => {
    await renderReceipt({ ...send, isReceive: true });

    expect(rowValue(LL.SendBitcoinScreen.sender())).toBe('alice');
    expect(rowValue(LL.SendBitcoinScreen.recipient())).toBe('bob');
  });

  it('shows a receive to an invoice with the invoice as Recipient and no Sender', async () => {
    await renderReceipt({
      ...send,
      isReceive: true,
      counterParty: undefined,
      paidTo: invoice,
      paymentType: 'lightning',
    });

    expect(screen.queryByText(LL.SendBitcoinScreen.sender())).toBeNull();
    expect(screen.queryByText(invoice)).toBeNull();
    await fireEvent.press(screen.getByTestId(`${LL.SendBitcoinScreen.recipient()} row`));
    expect(Clipboard.setString).toHaveBeenCalledWith(invoice);
  });

  it("doesn't copy the owner's own username", async () => {
    await renderReceipt({ ...send, isReceive: true });

    expect(screen.queryByTestId(`${LL.SendBitcoinScreen.recipient()} row`)).toBeNull();
  });

  it('labels the memo Message', async () => {
    await renderReceipt({ ...send, message: 'Dinner' });

    expect(rowValue(LL.SendBitcoinScreen.noteLabel())).toBe('Dinner');
    expect(LL.SendBitcoinScreen.noteLabel()).toBe('Message');
  });

  it('never shows an on-chain memo, which is a note to self', async () => {
    await renderReceipt({ ...send, paymentType: 'onchain', message: 'Rent for March' });

    expect(screen.queryByText('Rent for March')).toBeNull();
    expect(screen.queryByText(LL.SendBitcoinScreen.noteLabel())).toBeNull();
  });
});
