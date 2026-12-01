import { loadLocale } from '@app/i18n/i18n-util.sync';
import { CardFeeScheduleScreen } from '@app/screens/card-screen/card-fee-schedule-screen';
import { fireEvent, render } from '@testing-library/react-native';
import InAppBrowser from 'react-native-inappbrowser-reborn';
import { flushEffects } from '../../../__tests__/helpers/flush-effects';
import { ContextForScreen } from '../../../__tests__/screens/helper';

jest.mock('react-native-inappbrowser-reborn', () => ({
  open: jest.fn(),
}));

const mockGoBack = jest.fn();
jest.mock('@react-navigation/native', () => {
  const actualNav = jest.requireActual('@react-navigation/native');
  return {
    ...actualNav,
    useNavigation: () => ({
      goBack: mockGoBack,
    }),
  };
});

jest.mock('@app/config/feature-flags-context', () => ({
  useRemoteConfig: () => ({
    cardSubscriptionPriceUsd: 1000,
    cardReplacementFeeUsd: 10,
    cardUsdTransactionFeePercent: 1.21,
    cardForeignTransactionFeePercent: 2.21,
    cardMaxOverdraftUsd: 200,
    cardLateRepaymentFeeUsd: 25,
    cardCardholderAgreementUrl: 'https://example.com/cardholder',
  }),
}));

jest.mock('@app/hooks/use-display-currency', () => ({
  useDisplayCurrency: () => ({
    formatCurrency: ({ amountInMajorUnits }: { amountInMajorUnits: number }) =>
      `$${amountInMajorUnits}`,
  }),
}));

describe('CardFeeScheduleScreen', () => {
  beforeEach(() => {
    loadLocale('en');
    jest.clearAllMocks();
  });

  it('renders without crashing', async () => {
    const { toJSON } = await render(
      <ContextForScreen>
        <CardFeeScheduleScreen />
      </ContextForScreen>,
    );

    await flushEffects();

    expect(toJSON()).toBeTruthy();
  });

  it('displays the three fee sections', async () => {
    const { getByText } = await render(
      <ContextForScreen>
        <CardFeeScheduleScreen />
      </ContextForScreen>,
    );

    await flushEffects();

    expect(getByText('Card fees')).toBeTruthy();
    expect(getByText('Transaction fees')).toBeTruthy();
    expect(getByText('Overdraft (funded mode)')).toBeTruthy();
  });

  it('renders the annual fee with the injected amount', async () => {
    const { getByText } = await render(
      <ContextForScreen>
        <CardFeeScheduleScreen />
      </ContextForScreen>,
    );

    await flushEffects();

    expect(getByText('Annual fee')).toBeTruthy();
    expect(getByText('$1000 / year')).toBeTruthy();
  });

  it('renders every fee amount', async () => {
    const { getByText } = await render(
      <ContextForScreen>
        <CardFeeScheduleScreen />
      </ContextForScreen>,
    );

    await flushEffects();

    expect(getByText('$10')).toBeTruthy();
    expect(getByText('1.21%')).toBeTruthy();
    expect(getByText('2.21%')).toBeTruthy();
    expect(getByText('$200')).toBeTruthy();
    expect(getByText('$25')).toBeTruthy();
  });

  it('displays the BTC conversion and cardholder agreement notices', async () => {
    const { getByText } = await render(
      <ContextForScreen>
        <CardFeeScheduleScreen />
      </ContextForScreen>,
    );

    await flushEffects();

    expect(getByText('BTC Conversion')).toBeTruthy();
    expect(getByText('Cardholder Agreement')).toBeTruthy();
  });

  it('opens the cardholder agreement when the notice link is pressed', async () => {
    const { getByText } = await render(
      <ContextForScreen>
        <CardFeeScheduleScreen />
      </ContextForScreen>,
    );

    await flushEffects();

    await fireEvent.press(getByText('Cardholder Agreement'));
    await flushEffects();

    expect(InAppBrowser.open).toHaveBeenCalledWith('https://example.com/cardholder');
  });

  it('shows the additional fee details expanded by default', async () => {
    const { getByText } = await render(
      <ContextForScreen>
        <CardFeeScheduleScreen />
      </ContextForScreen>,
    );

    await flushEffects();

    expect(getByText('Foreign currency')).toBeTruthy();
    expect(getByText('No hidden fees')).toBeTruthy();
  });

  it('collapses the additional fee details when the header is pressed', async () => {
    const { getByText, queryByText } = await render(
      <ContextForScreen>
        <CardFeeScheduleScreen />
      </ContextForScreen>,
    );

    await flushEffects();

    expect(getByText('No hidden fees')).toBeTruthy();

    await fireEvent.press(getByText('Additional fee details'));

    expect(queryByText('No hidden fees')).toBeNull();
  });

  it('navigates back when the Back button is pressed', async () => {
    const { getByText } = await render(
      <ContextForScreen>
        <CardFeeScheduleScreen />
      </ContextForScreen>,
    );

    await flushEffects();

    await fireEvent.press(getByText('Back'));

    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });
});
