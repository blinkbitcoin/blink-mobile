import { loadLocale } from '@app/i18n/i18n-util.sync';
import { MerchantSelectionScreen } from '@app/screens/send-bitcoin-screen/merchant-selection-screen';
import { DestinationDirection } from '@app/screens/send-bitcoin-screen/payment-destination/index.types';
import { resolveMerchantChoiceDestination } from '@app/screens/send-bitcoin-screen/payment-destination/merchant';
import { PaymentType } from '@blinkbitcoin/blink-client';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert, StyleSheet } from 'react-native';

import { flushEffects } from '../../../__tests__/helpers/flush-effects';
import { ContextForScreenWithTheme } from '../../../__tests__/screens/helper';

const mockReplace = jest.fn();
const mockAccountDefaultWalletQuery = jest.fn();
const mockRecordError = jest.fn();
const mockScanContext = {
  myWalletIds: ['btc-wallet-id'],
  bitcoinNetwork: 'mainnet',
  lnurlDomains: ['blink.sv'],
};
let mockSelfCustodialSdk: unknown;
let mockSparkNetwork = 'MAINNET';
const mockFocusCleanups: (() => void)[] = [];

jest.mock('@react-native-firebase/crashlytics', () =>
  jest.requireActual('@mocks/firebase-modular').fromNamespaced('getCrashlytics', () => ({
    log: jest.fn(),
    recordError: mockRecordError,
  })),
);

jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useAccountDefaultWalletLazyQuery: () => [mockAccountDefaultWalletQuery],
}));

jest.mock('@app/hooks', () => ({
  ...jest.requireActual('@app/hooks'),
  useAppConfig: () => ({
    appConfig: {
      blinkInstance: { lnAddressHostname: 'blink.sv' },
    },
  }),
  useDisplayCurrency: () => ({ displayCurrency: 'USD' }),
}));

jest.mock('@app/hooks/use-scan-context', () => ({
  useScanContext: () => mockScanContext,
}));

jest.mock('@app/self-custodial/hooks/use-spark-network', () => ({
  useSparkNetwork: () => mockSparkNetwork,
}));

jest.mock('@app/self-custodial/providers/wallet', () => ({
  useSelfCustodialWallet: () => ({ sdk: mockSelfCustodialSdk }),
}));

jest.mock('@app/screens/send-bitcoin-screen/payment-destination/merchant', () => ({
  resolveMerchantChoiceDestination: jest.fn(),
}));

jest.mock('@app/utils/analytics', () => ({
  logParseDestinationResult: jest.fn(),
}));

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useFocusEffect: (effect: () => undefined | (() => void)) => {
    const cleanup = effect();
    if (cleanup) mockFocusCleanups.push(cleanup);
  },
  useNavigation: () => ({
    replace: mockReplace,
  }),
}));

const merchants = [
  {
    id: 'picknpay',
    lnurl:
      '00020129530023za.co.electrum.picknpay0122RD2HAK3KTI53EC%2Fconfirm520458125303710540115802ZA5916cryptoqrtestscan6002CT63049BE2@cryptoqr.net',
    category: 'merchant-payment' as const,
    title: 'Pick n Pay',
    description: 'Pay at Pick n Pay with Bitcoin',
    companyName: 'Money Badger',
    termsUrl: 'https://www.moneybadger.co.za/deals/terms-and-conditions',
  },
  {
    id: 'blink-boltz-usdc-arbitrum',
    lnurl: '0x52908400098527886E0F7030069857D2E4169EE7+USDC+Arbitrum@swap.blink.sv',
    category: 'swap' as const,
    title: 'USDC on Arbitrum',
    description: 'Swap USDC on Arbitrum to Bitcoin',
    companyName: 'Blink',
    termsUrl: 'https://blink.sv/terms',
  },
];

const route = {
  key: 'merchantSelection',
  name: 'merchantSelection',
  params: { merchants },
} as const;

const renderScreen = async (mode: 'light' | 'dark' = 'light', routeParams = route.params) =>
  render(
    <ContextForScreenWithTheme mode={mode}>
      <MerchantSelectionScreen route={{ ...route, params: routeParams }} />
    </ContextForScreenWithTheme>,
  );

describe('MerchantSelectionScreen', () => {
  const resolveMerchantChoiceDestinationMock =
    resolveMerchantChoiceDestination as jest.MockedFunction<
      typeof resolveMerchantChoiceDestination
    >;

  beforeEach(() => {
    jest.clearAllMocks();
    mockFocusCleanups.splice(0, mockFocusCleanups.length);
    jest.spyOn(Alert, 'alert').mockImplementation(jest.fn());
    loadLocale('en');
    Object.assign(mockScanContext, {
      myWalletIds: ['btc-wallet-id'],
      bitcoinNetwork: 'mainnet',
      lnurlDomains: ['blink.sv'],
    });
    mockSelfCustodialSdk = undefined;
    mockSparkNetwork = 'MAINNET';
    resolveMerchantChoiceDestinationMock.mockResolvedValue({
      valid: true,
      destinationDirection: DestinationDirection.Send,
      validDestination: {
        valid: true,
        paymentType: PaymentType.Lnurl,
        lnurl: merchants[1].lnurl,
        isMerchant: true,
        merchant: merchants[1],
        lnurlParams: {} as never,
      },
      createPaymentDetail: jest.fn(),
    });
  });

  it('renders merchant rows in order with titles, descriptions, and fallback icons', async () => {
    await renderScreen();

    expect(screen.getByText(merchants[0].title)).toBeTruthy();
    expect(screen.getByText(merchants[0].description)).toBeTruthy();
    expect(screen.getByText(merchants[1].title)).toBeTruthy();
    expect(screen.getByText(merchants[1].description)).toBeTruthy();
    expect(screen.getByTestId('merchant-0-title').props.children).toBe(merchants[0].title);
    expect(screen.getByTestId('merchant-0-description').props.children).toBe(
      merchants[0].description,
    );
    expect(screen.getByTestId('merchant-1-title').props.children).toBe(merchants[1].title);
    expect(screen.getByTestId('merchant-1-description').props.children).toBe(
      merchants[1].description,
    );
    expect(screen.getByTestId('icon-storefront')).toBeTruthy();
    expect(screen.getByTestId('icon-coins')).toBeTruthy();
  });

  it('selects a row and continues directly to details with the selected merchant lnurl for custodial accounts', async () => {
    await renderScreen();

    await fireEvent.press(
      screen.getByLabelText(`${merchants[1].title}. ${merchants[1].description}`),
    );

    expect(screen.getByTestId(`merchant-${merchants[1].id}-selected`)).toBeTruthy();

    await waitFor(() =>
      expect(resolveMerchantChoiceDestinationMock).toHaveBeenCalledWith(
        expect.objectContaining({
          merchant: merchants[1],
          params: expect.objectContaining({
            rawInput: merchants[1].lnurl,
            displayCurrency: 'USD',
            accountDefaultWalletQuery: mockAccountDefaultWalletQuery,
          }),
          sdk: null,
        }),
      ),
    );
    expect(mockReplace).toHaveBeenCalledWith('sendBitcoinDetails', {
      paymentDestination: expect.objectContaining({
        valid: true,
        destinationDirection: DestinationDirection.Send,
      }),
    });
    expect(mockReplace).not.toHaveBeenCalledWith('sendBitcoinDestination', {
      payment: '0x52908400098527886E0F7030069857D2E4169EE7',
    });
    expect(mockReplace).not.toHaveBeenCalledWith('sendBitcoinDestination', {
      payment: merchants[0].lnurl,
    });
  });

  it('resolves the selected merchant through the Breez Spark session for self-custodial accounts', async () => {
    const sparkSdk = { id: 'spark-sdk' };
    mockSelfCustodialSdk = sparkSdk;
    mockSparkNetwork = 'REGTEST';
    Object.assign(mockScanContext, {
      myWalletIds: ['spark-wallet-id'],
      bitcoinNetwork: 'regtest',
      lnurlDomains: [],
    });

    await renderScreen();

    await fireEvent.press(
      screen.getByLabelText(`${merchants[1].title}. ${merchants[1].description}`),
    );

    await waitFor(() =>
      expect(resolveMerchantChoiceDestinationMock).toHaveBeenCalledWith(
        expect.objectContaining({
          merchant: merchants[1],
          params: expect.objectContaining({
            rawInput: merchants[1].lnurl,
            myWalletIds: ['spark-wallet-id'],
            bitcoinNetwork: 'regtest',
            lnurlDomains: [],
            accountDefaultWalletQuery: mockAccountDefaultWalletQuery,
            displayCurrency: 'USD',
          }),
          sdk: sparkSdk,
        }),
      ),
    );
    expect(mockReplace).toHaveBeenCalledWith('sendBitcoinDetails', {
      paymentDestination: expect.objectContaining({
        valid: true,
        destinationDirection: DestinationDirection.Send,
      }),
    });
  });

  it('falls back to destination parsing screen if the selected merchant cannot resolve', async () => {
    resolveMerchantChoiceDestinationMock.mockResolvedValue({
      valid: false,
      invalidReason: 'UnknownDestination',
      invalidPaymentDestination: {
        paymentType: PaymentType.Lnurl,
        valid: false,
      } as never,
    });
    await renderScreen();

    await fireEvent.press(
      screen.getByLabelText(`${merchants[1].title}. ${merchants[1].description}`),
    );

    await waitFor(() =>
      expect(mockReplace).toHaveBeenCalledWith('sendBitcoinDestination', {
        payment: merchants[1].lnurl,
      }),
    );
  });

  it('disables merchant rows while the selected merchant is resolving', async () => {
    let resolveSelectedMerchant = (
      _value: Awaited<ReturnType<typeof resolveMerchantChoiceDestination>>,
    ): void => {
      throw new Error('the pending resolution was never captured');
    };
    resolveMerchantChoiceDestinationMock.mockReturnValue(
      new Promise((resolve) => {
        resolveSelectedMerchant = resolve;
      }),
    );
    await renderScreen();

    /** Not awaited: the press settles only once the resolution does. */
    const selectingPress = fireEvent.press(
      screen.getByLabelText(`${merchants[1].title}. ${merchants[1].description}`),
    );
    await waitFor(() => expect(resolveMerchantChoiceDestinationMock).toHaveBeenCalledTimes(1));

    await fireEvent.press(
      screen.getByLabelText(`${merchants[0].title}. ${merchants[0].description}`),
    );
    expect(resolveMerchantChoiceDestinationMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveSelectedMerchant({
        valid: false,
        invalidReason: 'UnknownDestination',
        invalidPaymentDestination: {
          paymentType: PaymentType.Lnurl,
          valid: false,
        } as never,
      });
      await selectingPress;
    });

    await waitFor(() =>
      expect(mockReplace).toHaveBeenCalledWith('sendBitcoinDestination', {
        payment: merchants[1].lnurl,
      }),
    );
  });

  it('clears selection and alerts if selected merchant resolution throws', async () => {
    const error = new Error('LNURL failed');
    resolveMerchantChoiceDestinationMock.mockRejectedValue(error);
    await renderScreen();

    await fireEvent.press(
      screen.getByLabelText(`${merchants[1].title}. ${merchants[1].description}`),
    );

    await waitFor(() => expect(mockRecordError).toHaveBeenCalledWith(error));
    expect(Alert.alert).toHaveBeenCalledWith(error.toString(), '', [{ text: 'OK' }]);
    expect(screen.queryByTestId(`merchant-${merchants[1].id}-selected`)).toBeNull();

    resolveMerchantChoiceDestinationMock.mockResolvedValue({
      valid: false,
      invalidReason: 'UnknownDestination',
      invalidPaymentDestination: {
        paymentType: PaymentType.Lnurl,
        valid: false,
      } as never,
    });
    await fireEvent.press(
      screen.getByLabelText(`${merchants[0].title}. ${merchants[0].description}`),
    );
    await waitFor(() => expect(resolveMerchantChoiceDestinationMock).toHaveBeenCalledTimes(2));
  });

  it('does not navigate or alert when resolution completes after blur', async () => {
    let resolveSelectedMerchant = (
      _value: Awaited<ReturnType<typeof resolveMerchantChoiceDestination>>,
    ): void => {
      throw new Error('the pending resolution was never captured');
    };
    resolveMerchantChoiceDestinationMock.mockReturnValue(
      new Promise((resolve) => {
        resolveSelectedMerchant = resolve;
      }),
    );
    await renderScreen();

    /** Not awaited: the press settles only once the resolution does, after the blur. */
    const selectingPress = fireEvent.press(
      screen.getByLabelText(`${merchants[1].title}. ${merchants[1].description}`),
    );
    await waitFor(() => expect(resolveMerchantChoiceDestinationMock).toHaveBeenCalledTimes(1));
    for (const cleanup of mockFocusCleanups) {
      cleanup();
    }
    mockRecordError.mockClear();
    await act(async () => {
      resolveSelectedMerchant({
        valid: true,
        destinationDirection: DestinationDirection.Send,
        validDestination: {
          valid: true,
          paymentType: PaymentType.Lnurl,
          lnurl: merchants[1].lnurl,
          isMerchant: true,
          merchant: merchants[1],
          lnurlParams: {} as never,
        },
        createPaymentDetail: jest.fn(),
      });
      await selectingPress;
    });

    await waitFor(() => expect(resolveMerchantChoiceDestinationMock).toHaveBeenCalled());
    expect(mockReplace).not.toHaveBeenCalled();
    expect(mockRecordError).not.toHaveBeenCalled();
    expect(Alert.alert).not.toHaveBeenCalled();
  });

  it('limits long merchant text without dropping row content', async () => {
    const longMerchants = [
      {
        ...merchants[0],
        title: 'A very long merchant title that should stay constrained to one rendered line',
        description:
          'A very long merchant description that should stay constrained to two rendered lines and ellipsize instead of breaking the compact row layout',
      },
    ];

    await renderScreen('light', { merchants: longMerchants });

    expect(screen.getByTestId('merchant-0-title').props.numberOfLines).toBe(1);
    expect(screen.getByTestId('merchant-0-title').props.ellipsizeMode).toBe('tail');
    expect(screen.getByTestId('merchant-0-description').props.numberOfLines).toBe(2);
    expect(screen.getByTestId('merchant-0-description').props.ellipsizeMode).toBe('tail');
    expect(screen.getByText(longMerchants[0].title)).toBeTruthy();
    expect(screen.getByText(longMerchants[0].description)).toBeTruthy();
  });

  it('uses readable themed colors in light and dark mode', async () => {
    const lightRender = await renderScreen('light');
    const lightContainer = StyleSheet.flatten(
      screen.getByTestId('merchant-selection-screen').props.style,
    );
    const lightTitle = StyleSheet.flatten(screen.getByTestId('merchant-0-title').props.style);
    const lightDescription = StyleSheet.flatten(
      screen.getByTestId('merchant-0-description').props.style,
    );

    expect(lightContainer.backgroundColor).toBeTruthy();
    expect(lightTitle.color).toBeTruthy();
    expect(lightDescription.color).toBeTruthy();
    expect(lightTitle.color).not.toBe(lightDescription.color);

    await lightRender.unmount();

    await renderScreen('dark');
    const darkContainer = StyleSheet.flatten(
      screen.getByTestId('merchant-selection-screen').props.style,
    );
    const darkTitle = StyleSheet.flatten(screen.getByTestId('merchant-0-title').props.style);
    const darkDescription = StyleSheet.flatten(
      screen.getByTestId('merchant-0-description').props.style,
    );

    expect(screen.getByText(merchants[0].title)).toBeTruthy();
    expect(screen.getByText(merchants[1].title)).toBeTruthy();
    expect(darkContainer.backgroundColor).toBeTruthy();
    expect(darkTitle.color).toBeTruthy();
    expect(darkDescription.color).toBeTruthy();
    expect(darkTitle.color).not.toBe(darkDescription.color);
    expect(darkContainer.backgroundColor).not.toBe(lightContainer.backgroundColor);
  });

  it('opens the destination screen with the merchant lnurl when no bitcoin network is known', async () => {
    Object.assign(mockScanContext, { bitcoinNetwork: undefined });
    await renderScreen();

    await fireEvent.press(
      screen.getByLabelText(`${merchants[0].title}. ${merchants[0].description}`),
    );

    await waitFor(() =>
      expect(mockReplace).toHaveBeenCalledWith('sendBitcoinDestination', {
        payment: merchants[0].lnurl,
      }),
    );
    expect(resolveMerchantChoiceDestinationMock).not.toHaveBeenCalled();
    expect(screen.getByTestId(`merchant-${merchants[0].id}-selected`)).toBeTruthy();
  });

  it('keeps the selection and stays silent when resolution fails after blur', async () => {
    let rejectSelectedMerchant = (_reason: unknown): void => {
      throw new Error('the pending resolution was never captured');
    };
    resolveMerchantChoiceDestinationMock.mockReturnValue(
      new Promise((_, reject) => {
        rejectSelectedMerchant = reject;
      }),
    );
    await renderScreen();

    /** Not awaited: the press settles only once the resolution does, after the blur. */
    const selectingPress = fireEvent.press(
      screen.getByLabelText(`${merchants[1].title}. ${merchants[1].description}`),
    );
    await waitFor(() => expect(resolveMerchantChoiceDestinationMock).toHaveBeenCalledTimes(1));
    for (const cleanup of mockFocusCleanups) {
      cleanup();
    }
    await act(async () => {
      rejectSelectedMerchant(new Error('late failure'));
      await selectingPress;
    });

    await flushEffects();
    expect(resolveMerchantChoiceDestinationMock).toHaveBeenCalledTimes(1);
    expect(mockRecordError).not.toHaveBeenCalled();
    expect(Alert.alert).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
    expect(screen.getByTestId(`merchant-${merchants[1].id}-selected`)).toBeTruthy();
  });

  it('clears the selection without alerting when resolution throws a non-error value', async () => {
    resolveMerchantChoiceDestinationMock.mockRejectedValue('not an error');
    await renderScreen();

    await fireEvent.press(
      screen.getByLabelText(`${merchants[1].title}. ${merchants[1].description}`),
    );

    await flushEffects();
    expect(screen.queryByTestId(`merchant-${merchants[1].id}-selected`)).toBeNull();
    expect(mockRecordError).not.toHaveBeenCalled();
    expect(Alert.alert).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('falls back to the company name and then the screen title for untitled merchants', async () => {
    await renderScreen('light', {
      merchants: [
        { ...merchants[0], id: 'no-title', title: '' },
        {
          ...merchants[1],
          id: 'no-names',
          title: '',
          companyName: '',
          description: '',
        },
      ],
    });
    await flushEffects();

    expect(screen.getByTestId('merchant-0-title').props.children).toBe('Money Badger');
    expect(screen.getByTestId('merchant-1-title').props.children).toBe('Choose payment option');
    expect(screen.getByLabelText(`Money Badger. ${merchants[0].description}`)).toBeTruthy();
    expect(screen.getByLabelText('Choose payment option')).toBeTruthy();
  });

  it('dims a row while it is pressed', async () => {
    await renderScreen();
    await flushEffects();
    /** Only host output is visible, so drive Pressable's real press-in through the touch
     *  responder and read the style it renders, then cancel the touch so no press fires. */
    const rowLabel = `${merchants[0].title}. ${merchants[0].description}`;
    const touch = (registrationName: string) => ({
      nativeEvent: {
        changedTouches: [],
        identifier: 0,
        locationX: 0,
        locationY: 0,
        pageX: 0,
        pageY: 0,
        target: 0,
        timestamp: Date.now(),
        touches: [],
      },
      currentTarget: { measure: () => undefined },
      persist: () => undefined,
      dispatchConfig: { registrationName },
    });
    const rowOpacity = () =>
      StyleSheet.flatten(screen.getByLabelText(rowLabel).props.style).opacity;

    expect(rowOpacity()).toBeUndefined();

    await fireEvent(screen.getByLabelText(rowLabel), 'responderGrant', touch('onResponderGrant'));
    expect(rowOpacity()).toBe(0.7);

    await fireEvent(
      screen.getByLabelText(rowLabel),
      'responderTerminate',
      touch('onResponderTerminate'),
    );
    /** Pressability holds the pressed state for its minimum press duration before releasing. */
    await waitFor(() => expect(rowOpacity()).toBeUndefined());
  });

  it('shows the empty message when there are no merchants', async () => {
    await renderScreen('light', { merchants: [] });
    await flushEffects();

    expect(screen.getByText('No payment options are available.')).toBeTruthy();
  });
});
