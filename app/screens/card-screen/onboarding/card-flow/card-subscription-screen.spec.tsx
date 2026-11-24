import { loadLocale } from '@app/i18n/i18n-util.sync';
import { CardSubscriptionScreen } from '@app/screens/card-screen/onboarding/card-flow/card-subscription-screen';
import { act, fireEvent, render } from '@testing-library/react-native';
import InAppBrowser from 'react-native-inappbrowser-reborn';
import { ContextForScreen } from '../../../../../__tests__/screens/helper';

jest.mock('@rn-vui/themed', () =>
  jest.requireActual('../../../../../__tests__/helpers/card-flow-mocks').mockThemedWithCheckbox(),
);

const mockNavigate = jest.fn();
const mockSetOptions = jest.fn();
const mockUseRoute = jest.fn();

jest.mock('@react-navigation/native', () => {
  const actualNav = jest.requireActual('@react-navigation/native');
  return {
    ...actualNav,
    useNavigation: () => ({
      navigate: mockNavigate,
      setOptions: mockSetOptions,
    }),
    useRoute: () => mockUseRoute(),
  };
});

jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  WalletCurrency: { Usd: 'USD' },
}));

jest.mock('react-native-inappbrowser-reborn', () => ({
  open: jest.fn(),
}));

let mockPriceUsd = 1000;

jest.mock('@app/config/feature-flags-context', () => ({
  useRemoteConfig: () => ({
    cardTermsAndConditionsUrl: 'https://example.com/terms',
    cardPrivacyPolicyUrl: 'https://example.com/privacy',
    cardCardholderAgreementUrl: 'https://example.com/cardholder',
    cardSubscriptionPriceUsd: mockPriceUsd,
  }),
}));

jest.mock('@app/hooks/use-display-currency', () => ({
  useDisplayCurrency: () => ({
    formatCurrency: ({ amountInMajorUnits }: { amountInMajorUnits: number }) =>
      `$${amountInMajorUnits.toFixed(2)}`,
    formatMoneyAmount: ({
      moneyAmount,
      noFractionDigits,
    }: {
      moneyAmount: { amount: number };
      noFractionDigits?: boolean;
    }) => `$${(moneyAmount.amount / 100).toFixed(noFractionDigits ? 0 : 2)}`,
  }),
}));

/** Captures console.log so a stray log does not reach the CI output. */
let consoleLogSpy: jest.SpyInstance;

beforeEach(() => {
  consoleLogSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
  consoleLogSpy.mockRestore();
  mockPriceUsd = 1000;
});

const NOTICE_CHECKBOX_INDEX = 0;
const FEE_SCHEDULE_CHECKBOX_INDEX = 1;
const AGREEMENT_CHECKBOX_INDEX = 2;
const ALL_SUBSCRIBE_CHECKBOXES = [
  NOTICE_CHECKBOX_INDEX,
  FEE_SCHEDULE_CHECKBOX_INDEX,
  AGREEMENT_CHECKBOX_INDEX,
];

const renderScreen = async () => {
  const screen = await render(
    <ContextForScreen>
      <CardSubscriptionScreen />
    </ContextForScreen>,
  );
  await act(async () => {});
  return screen;
};

const checkBoxes = async (
  getAllByTestId: Awaited<ReturnType<typeof render>>['getAllByTestId'],
  indexes: number[],
) => {
  const unchecked = getAllByTestId('checkbox-unchecked');
  await act(async () => {
    for (const index of indexes) {
      await fireEvent.press(unchecked[index]);
    }
  });
};

describe('CardSubscriptionScreen - free offer', () => {
  beforeEach(() => {
    loadLocale('en');
    jest.clearAllMocks();
    mockPriceUsd = 0;
    mockUseRoute.mockReturnValue({ name: 'cardOnboardingSubscribeScreen' });
  });

  it('shows the membership as free for now, with nothing to pay', async () => {
    const { getByText, getAllByText } = await renderScreen();

    expect(getByText('Free')).toBeTruthy();
    expect(getByText('for now')).toBeTruthy();
    expect(getByText('Blink Card')).toBeTruthy();
    expect(getByText('Other member benefits')).toBeTruthy();
    expect(getAllByText('$0')).toHaveLength(2);
  });

  it('asks to acknowledge that a fee may come later', async () => {
    const { getByText } = await renderScreen();

    expect(
      getByText(
        'I understand Blink Orange is free for now, and that a membership fee may be introduced later, with notice',
      ),
    ).toBeTruthy();
  });

  it('leaves the header without a title', async () => {
    await renderScreen();

    expect(mockSetOptions).toHaveBeenCalledWith({ title: '' });
  });

  it('keeps the identity check closed until the agreements are accepted', async () => {
    const { getByText, getAllByTestId } = await renderScreen();

    await checkBoxes(getAllByTestId, [NOTICE_CHECKBOX_INDEX, FEE_SCHEDULE_CHECKBOX_INDEX]);
    await act(async () => {
      await fireEvent.press(getByText('Accept'));
    });

    expect(mockNavigate).not.toHaveBeenCalledWith('cardOnboardingVerifyIdentityScreen');
  });

  it('opens the identity check once every checkbox is accepted', async () => {
    const { getByText, getAllByTestId } = await renderScreen();

    await checkBoxes(getAllByTestId, ALL_SUBSCRIBE_CHECKBOXES);
    await act(async () => {
      await fireEvent.press(getByText('Accept'));
    });

    expect(mockNavigate).toHaveBeenCalledWith('cardOnboardingVerifyIdentityScreen');
  });
});

describe('CardSubscriptionScreen - paid offer', () => {
  beforeEach(() => {
    loadLocale('en');
    jest.clearAllMocks();
    mockUseRoute.mockReturnValue({ name: 'cardOnboardingSubscribeScreen' });
  });

  it('shows the yearly price with the first year free', async () => {
    const { getByText } = await renderScreen();

    expect(getByText('Blink Orange')).toBeTruthy();
    expect(getByText('$1000.00')).toBeTruthy();
    expect(getByText('per year')).toBeTruthy();
    expect(getByText('Special offer')).toBeTruthy();
    expect(getByText('First year free')).toBeTruthy();
  });

  it('titles the header Subscribe', async () => {
    await renderScreen();

    expect(mockSetOptions).toHaveBeenCalledWith({ title: 'Subscribe' });
  });

  it('displays renew checkbox text', async () => {
    const { getByText } = await renderScreen();

    expect(
      getByText('I understand my subscription will automatically renew in 12 months'),
    ).toBeTruthy();
  });

  /** Accept starts the card KYC, so the agreements are asked for before it. */
  it('asks to accept the agreements on this step', async () => {
    const { getByText, getAllByTestId } = await renderScreen();

    expect(getByText('Terms of Service')).toBeTruthy();
    expect(getByText('Privacy Policy')).toBeTruthy();
    expect(getByText('Cardholder Agreement')).toBeTruthy();
    expect(getAllByTestId('checkbox-unchecked')).toHaveLength(3);
  });

  it('opens the agreement links when pressed', async () => {
    const { getByText } = await renderScreen();

    await act(async () => {
      await fireEvent.press(getByText('Terms of Service'));
      await fireEvent.press(getByText('Privacy Policy'));
      await fireEvent.press(getByText('Cardholder Agreement'));
    });

    expect(InAppBrowser.open).toHaveBeenCalledWith('https://example.com/terms');
    expect(InAppBrowser.open).toHaveBeenCalledWith('https://example.com/privacy');
    expect(InAppBrowser.open).toHaveBeenCalledWith('https://example.com/cardholder');
  });

  it('navigates to the fee schedule screen when the link is pressed', async () => {
    const { getByText } = await renderScreen();

    await act(async () => {
      await fireEvent.press(getByText('Blink Card Fee Schedule'));
    });

    expect(mockNavigate).toHaveBeenCalledWith('cardFeeScheduleScreen');
  });

  it('button is disabled when no checkbox is checked', async () => {
    const { getByText } = await renderScreen();

    await act(async () => {
      await fireEvent.press(getByText('Accept'));
    });

    expect(mockNavigate).not.toHaveBeenCalledWith('cardOnboardingVerifyIdentityScreen');
  });

  it('keeps the button disabled when only the renew checkbox is checked', async () => {
    const { getByText, getAllByTestId } = await renderScreen();

    await checkBoxes(getAllByTestId, [NOTICE_CHECKBOX_INDEX]);
    await act(async () => {
      await fireEvent.press(getByText('Accept'));
    });

    expect(mockNavigate).not.toHaveBeenCalledWith('cardOnboardingVerifyIdentityScreen');
  });

  it('keeps the button disabled when only the fee schedule checkbox is checked', async () => {
    const { getByText, getAllByTestId } = await renderScreen();

    await checkBoxes(getAllByTestId, [FEE_SCHEDULE_CHECKBOX_INDEX]);
    await act(async () => {
      await fireEvent.press(getByText('Accept'));
    });

    expect(mockNavigate).not.toHaveBeenCalledWith('cardOnboardingVerifyIdentityScreen');
  });

  it('keeps the button disabled when only the agreements are accepted', async () => {
    const { getByText, getAllByTestId } = await renderScreen();

    await checkBoxes(getAllByTestId, [AGREEMENT_CHECKBOX_INDEX]);
    await act(async () => {
      await fireEvent.press(getByText('Accept'));
    });

    expect(mockNavigate).not.toHaveBeenCalledWith('cardOnboardingVerifyIdentityScreen');
  });

  /** Accept starts the card KYC: renewal and fee schedule alone never reach it. */
  it('keeps the identity check closed until the agreements are accepted', async () => {
    const { getByText, getAllByTestId } = await renderScreen();

    await checkBoxes(getAllByTestId, [NOTICE_CHECKBOX_INDEX, FEE_SCHEDULE_CHECKBOX_INDEX]);
    await act(async () => {
      await fireEvent.press(getByText('Accept'));
    });

    expect(mockNavigate).not.toHaveBeenCalledWith('cardOnboardingVerifyIdentityScreen');
  });

  it('opens the identity check once renewal, fee schedule and agreements are accepted', async () => {
    const { getByText, getAllByTestId } = await renderScreen();

    await checkBoxes(getAllByTestId, ALL_SUBSCRIBE_CHECKBOXES);
    await act(async () => {
      await fireEvent.press(getByText('Accept'));
    });

    expect(mockNavigate).toHaveBeenCalledWith('cardOnboardingVerifyIdentityScreen');
  });

  it('unchecks a checkbox when pressed again', async () => {
    const { getByText, getAllByTestId, getByTestId } = await renderScreen();

    await checkBoxes(getAllByTestId, ALL_SUBSCRIBE_CHECKBOXES);
    await act(async () => {
      await fireEvent.press(getAllByTestId('checkbox-checked')[NOTICE_CHECKBOX_INDEX]);
    });
    await act(async () => {
      await fireEvent.press(getByText('Accept'));
    });

    expect(getByTestId('checkbox-unchecked')).toBeTruthy();
    expect(mockNavigate).not.toHaveBeenCalledWith('cardOnboardingVerifyIdentityScreen');
  });
});

describe('CardSubscriptionScreen - price change while mounted', () => {
  beforeEach(() => {
    loadLocale('en');
    jest.clearAllMocks();
    mockUseRoute.mockReturnValue({ name: 'cardOnboardingSubscribeScreen' });
  });

  const changePrice = async (
    rerender: Awaited<ReturnType<typeof render>>['rerender'],
    priceUsd: number,
  ) => {
    mockPriceUsd = priceUsd;
    await act(async () => {
      await rerender(
        <ContextForScreen>
          <CardSubscriptionScreen />
        </ContextForScreen>,
      );
    });
  };

  const priceChanges = [
    { from: 'free', to: 'paid', fromPriceUsd: 0, toPriceUsd: 1000 },
    { from: 'paid', to: 'free', fromPriceUsd: 1000, toPriceUsd: 0 },
  ];

  priceChanges.forEach(({ from, to, fromPriceUsd, toPriceUsd }) => {
    it(`asks again for the notice when the offer turns from ${from} to ${to}`, async () => {
      mockPriceUsd = fromPriceUsd;
      const { getByText, getAllByTestId, getByTestId, rerender } = await renderScreen();

      await checkBoxes(getAllByTestId, ALL_SUBSCRIBE_CHECKBOXES);
      await changePrice(rerender, toPriceUsd);
      await act(async () => {
        await fireEvent.press(getByText('Accept'));
      });

      expect(getAllByTestId('checkbox-unchecked')).toHaveLength(1);
      expect(mockNavigate).not.toHaveBeenCalledWith('cardOnboardingVerifyIdentityScreen');

      await act(async () => {
        await fireEvent.press(getByTestId('checkbox-unchecked'));
      });
      await act(async () => {
        await fireEvent.press(getByText('Accept'));
      });

      expect(mockNavigate).toHaveBeenCalledWith('cardOnboardingVerifyIdentityScreen');
    });
  });
});

describe('CardSubscriptionScreen - payment variant', () => {
  beforeEach(() => {
    loadLocale('en');
    jest.clearAllMocks();
    mockUseRoute.mockReturnValue({ name: 'cardOnboardingPaymentScreen' });
  });

  it('displays payment pending status', async () => {
    const { getByText } = await renderScreen();

    expect(getByText('Status')).toBeTruthy();
    expect(getByText('Payment Pending')).toBeTruthy();
  });

  it('keeps the header title the navigator gives it', async () => {
    await renderScreen();

    expect(mockSetOptions).not.toHaveBeenCalled();
  });

  it('does not display renew checkbox', async () => {
    const { queryByText } = await renderScreen();

    expect(
      queryByText('I understand my subscription will automatically renew in 12 months'),
    ).toBeNull();
  });

  // The payment flow is still a TODO: main logs it, this app leaves a comment (no console
  // in app code), so the press goes nowhere yet.
  it('leaves the pending payment flow instead of opening the identity check', async () => {
    const { getByText, getByTestId } = await renderScreen();

    await act(async () => {
      await fireEvent.press(getByTestId('checkbox-unchecked'));
    });
    await act(async () => {
      await fireEvent.press(getByText('Continue & Pay'));
    });

    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('opens the agreement links when pressed', async () => {
    const { getByText } = await renderScreen();

    await act(async () => {
      await fireEvent.press(getByText('Terms of Service'));
      await fireEvent.press(getByText('Privacy Policy'));
      await fireEvent.press(getByText('Cardholder Agreement'));
    });

    expect(InAppBrowser.open).toHaveBeenCalledWith('https://example.com/terms');
    expect(InAppBrowser.open).toHaveBeenCalledWith('https://example.com/privacy');
    expect(InAppBrowser.open).toHaveBeenCalledWith('https://example.com/cardholder');
  });
});
