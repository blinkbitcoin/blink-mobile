import { PaymentDestinationDisplay } from '@app/components/payment-destination-display';
import { fonts } from '@app/rne-theme/fonts';
import { render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { ContextForScreen } from '../../../__tests__/screens/helper';

const renderDisplay = async (props: { destination?: string; paymentType?: string }) =>
  render(
    <ContextForScreen>
      <PaymentDestinationDisplay {...props} />
    </ContextForScreen>,
  );

// Host ActivityIndicator elements in the rendered output.
const spinners = (view: Awaited<ReturnType<typeof renderDisplay>>) =>
  view.container.queryAll((node) => node.type === 'ActivityIndicator');

describe('PaymentDestinationDisplay', () => {
  it('shows a spinner while the destination is not known', async () => {
    const view = await renderDisplay({});
    const { toJSON } = view;

    expect(spinners(view)).toHaveLength(1);
    expect(JSON.stringify(toJSON())).not.toContain('"Text"');
  });

  it('shows a spinner for an empty destination', async () => {
    const view = await renderDisplay({ destination: '' });

    expect(spinners(view)).toHaveLength(1);
  });

  it('appends the lightning address domain to an intraledger username', async () => {
    const view = await renderDisplay({
      destination: 'alice',
      paymentType: 'intraledger',
    });
    const { getByText } = view;

    const text = getByText('alice@blink.sv');
    expect(text.props.numberOfLines).toBe(1);
    expect(text.props.ellipsizeMode).toBe('middle');
    expect(spinners(view)).toHaveLength(0);
  });

  it('shows a short destination as is for other payment types', async () => {
    const { getByText, queryByText } = await renderDisplay({
      destination: 'alice',
      paymentType: 'lightning',
    });

    expect(getByText('alice')).toBeTruthy();
    expect(queryByText(/@blink\.sv/)).toBeNull();
  });

  it('does not shorten a destination of 39 characters', async () => {
    const destination = 'a'.repeat(39);
    const { getByText } = await renderDisplay({ destination });

    expect(getByText(destination)).toBeTruthy();
  });

  it('highlights the first and last six characters of a long destination', async () => {
    const destination = `lnbc12${'x'.repeat(30)}end999`;
    const { getByText } = await renderDisplay({ destination, paymentType: 'intraledger' });

    const first = getByText('lnbc12');
    const last = getByText('end999');
    expect(StyleSheet.flatten(first.props.style).fontFamily).toBe(fonts.bold);
    expect(StyleSheet.flatten(last.props.style).fontFamily).toBe(fonts.bold);

    // the long form never appends the domain, even for intraledger
    const whole = getByText(`lnbc12${'x'.repeat(30)}end999`);
    expect(whole.props.numberOfLines).toBe(1);
    expect(whole.props.ellipsizeMode).toBe('middle');
    expect(whole.props.children).toEqual([expect.anything(), 'x'.repeat(30), expect.anything()]);
  });
});
