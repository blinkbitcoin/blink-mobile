import {
  useSendBitcoinDestinationQuery,
  useUsernameAvailableLazyQuery,
} from '@app/graphql/generated';
import { INITIAL_FOCUS_DELAY_MS } from '@app/hooks/use-initial-accessibility-focus';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { parseDestination } from '@app/screens/send-bitcoin-screen/payment-destination';
import {
  DestinationDirection,
  InvalidDestinationReason,
  type ParseDestinationResult,
} from '@app/screens/send-bitcoin-screen/payment-destination/index.types';
import SendBitcoinDestinationScreen from '@app/screens/send-bitcoin-screen/send-bitcoin-destination-screen';
import { reportError } from '@app/utils/error-logging';
import { toastShow } from '@app/utils/toast';
import {
  InvalidIntraledgerReason,
  InvalidOnchainDestinationReason,
  type ParsedPaymentDestination,
  PaymentType,
} from '@blinkbitcoin/blink-client';
import { it } from '@jest/globals';
import Clipboard from '@react-native-clipboard/clipboard';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import type { LnUrlPayServiceResponse, Satoshis } from 'lnurl-pay';
import { AccessibilityInfo, StyleSheet } from 'react-native';
import { flushEffects } from '../../../__tests__/helpers/flush-effects';
import { ContextForScreen } from '../../../__tests__/screens/helper';

const mockNavigate = jest.fn();
const mockReplace = jest.fn();
const mockSetParams = jest.fn();
// a stable navigation object, as React Navigation provides; a fresh object per
// render would re-run the scanPressed effect forever
const mockNavigation = {
  navigate: mockNavigate,
  replace: mockReplace,
  setParams: mockSetParams,
};

type MockedContact = {
  id: string;
  handle: string;
  username: string | null;
  alias: string | null;
  transactionsCount: number;
};

type MockedDestinationData = {
  globals: { network: string };
  me: {
    id: string;
    defaultAccount: {
      id: string;
      wallets: { id: string }[];
    };
    contacts: MockedContact[];
  };
};

const flushAsync = async () => {
  await act(async () => {
    await new Promise<void>((resolve) => {
      setTimeout(() => {
        resolve();
      }, 0);
    });
  });
};

// react-native-modal animates its mount/unmount via RN Animated timers; let those
// settle inside act() so their trailing setState doesn't fire outside act between tests.
const settleModalAnimations = async (): Promise<void> => {
  await act(async () => {
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 400);
    });
  });
};

let mockedDestinationData: MockedDestinationData = {
  globals: { network: 'mainnet' },
  me: {
    id: 'mocked-user-id',
    defaultAccount: {
      id: 'mocked-account-id',
      wallets: [{ id: 'btc-wallet-id' }],
    },
    contacts: [],
  },
};

jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useSendBitcoinDestinationQuery: jest.fn(() => ({
    loading: false,
    data: mockedDestinationData,
  })),
  useRealtimePriceQuery: jest.fn(() => ({})),
  useAccountDefaultWalletLazyQuery: jest.fn(() => [jest.fn()]),
  useUsernameAvailableLazyQuery: jest.fn(() => [jest.fn()]),
}));

jest.mock('@app/screens/send-bitcoin-screen/payment-destination', () => ({
  ...jest.requireActual('@app/screens/send-bitcoin-screen/payment-destination'),
  parseDestination: jest.fn(),
}));

let mockDeviceCountryCode: string | undefined = 'SV';
jest.mock('@app/hooks/use-device-location', () => ({
  __esModule: true,
  default: () => ({ countryCode: mockDeviceCountryCode, loading: false }),
}));

jest.mock('@app/hooks/use-app-config', () => ({
  useAppConfig: () => ({
    appConfig: {
      blinkInstance: { lnAddressHostname: 'blink.sv', name: 'Blink' },
    },
  }),
}));

jest.mock('@app/hooks/use-display-currency', () => ({
  useDisplayCurrency: () => ({ displayCurrency: 'USD' }),
}));

jest.mock('@react-native-clipboard/clipboard', () => ({
  getString: jest.fn(() => Promise.resolve('clipboard')),
  setString: jest.fn(),
}));

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => mockNavigation,
  useFocusEffect: (callback: () => undefined | (() => void)) => {
    const { useEffect } = jest.requireActual('react');
    useEffect(callback, [callback]);
  },
}));

// When set, the phone input reports its country info to the screen only once.
// The username route param effect re-runs every time that info changes, and a
// phone-number username flips focus (and resets the info) on each run, so
// without this it never settles in a test.
let mockPhoneInfoOnce = false;
jest.mock('@app/components/phone-input', () => {
  const actual = jest.requireActual('@app/components/phone-input');
  const ReactActual = jest.requireActual('react');
  const PhoneInput = (props: { onChangeInfo?: (info: unknown) => void }) => {
    const emitted = ReactActual.useRef(false);
    const onChangeInfo = (info: unknown) => {
      if (!mockPhoneInfoOnce) {
        props.onChangeInfo?.(info);
        return;
      }
      if (emitted.current || !info) return;
      emitted.current = true;
      props.onChangeInfo?.(info);
    };
    return ReactActual.createElement(actual.PhoneInput, { ...props, onChangeInfo });
  };
  return { ...actual, PhoneInput };
});

const mockCountryPicker = jest.fn();
jest.mock('@app/components/phone-input/country-code-picker', () => {
  const actual = jest.requireActual('@app/components/phone-input/country-code-picker');
  const ReactActual = jest.requireActual('react');
  const CountryCodePicker = (props: Record<string, unknown>) => {
    mockCountryPicker(props);
    return ReactActual.createElement(actual.CountryCodePicker, props);
  };
  return { ...actual, CountryCodePicker };
});

jest.mock('@app/utils/error-logging', () => ({
  reportError: jest.fn(),
}));

jest.mock('@app/utils/toast', () => ({
  toastShow: jest.fn(),
}));

const activeWalletWallets = [
  {
    id: 'btc-wallet-id',
    walletCurrency: 'BTC',
    balance: { currency: 'BTC', currencyCode: 'BTC', amount: 0 },
  },
];
const useActiveWalletMock = jest.fn(() => ({
  isSelfCustodial: false,
  isReady: true,
  needsBackendAuth: false,
  wallets: activeWalletWallets,
  status: 'ready',
  accountType: 'Custodial',
}));
jest.mock('@app/hooks/use-active-wallet', () => ({
  useActiveWallet: () => useActiveWalletMock(),
}));

const useSelfCustodialWalletMock = jest.fn(() => ({ sdk: undefined }));
jest.mock('@app/self-custodial/providers/wallet', () => ({
  useSelfCustodialWallet: () => useSelfCustodialWalletMock(),
}));

const useScanContextMock = jest.fn(() => ({
  myWalletIds: ['btc-wallet-id'],
  bitcoinNetwork: 'mainnet',
  lnurlDomains: ['blink.sv', 'blink.sv', 'pay.blink.sv', 'pay.bbw.sv'],
}));
jest.mock('@app/hooks/use-scan-context', () => ({
  useScanContext: () => useScanContextMock(),
}));

const mockIsIssuedOnchainAddressOf = jest.fn();
jest.mock('@app/self-custodial/storage/onchain-address', () => ({
  ...jest.requireActual('@app/self-custodial/storage/onchain-address'),
  isIssuedOnchainAddressOf: (...args: unknown[]) => mockIsIssuedOnchainAddressOf(...args),
}));

jest.mock('@app/self-custodial/payment-details/wrap-destination', () => ({
  wrapDestination: jest.fn((result: ParseDestinationResult): ParseDestinationResult => result),
}));

const sendBitcoinDestination = {
  name: 'sendBitcoinDestination',
  key: 'sendBitcoinDestination',
  params: {
    payment: '',
    username: '',
  },
} as const;

/** The rendered ActivityIndicator host elements. */
const activityIndicators = () =>
  screen.container.queryAll((node) => node.type === 'ActivityIndicator');

const getResponderByLabel = (label: string) => {
  const responders = screen.container.queryAll(
    (node) => node.type === 'View' && typeof node.props.onResponderRelease === 'function',
  );
  const match = responders.find((node) => within(node).queryByLabelText(label));
  if (!match) {
    throw new Error(`Responder not found for label: ${label}`);
  }
  return match;
};

// eslint-disable-next-line max-lines-per-function
describe('SendBitcoinDestinationScreen', () => {
  let LL: ReturnType<typeof i18nObject>;
  const parseDestinationMock = parseDestination as jest.MockedFunction<typeof parseDestination>;

  beforeEach(() => {
    jest.clearAllMocks();
    loadLocale('en');
    LL = i18nObject('en');
    useActiveWalletMock.mockReturnValue({
      isSelfCustodial: false,
      isReady: true,
      needsBackendAuth: false,
      wallets: activeWalletWallets,
      status: 'ready',
      accountType: 'Custodial',
    });
    useSelfCustodialWalletMock.mockReturnValue({ sdk: undefined });
    useScanContextMock.mockReturnValue({
      myWalletIds: ['btc-wallet-id'],
      bitcoinNetwork: 'mainnet',
      lnurlDomains: ['blink.sv', 'blink.sv', 'pay.blink.sv', 'pay.bbw.sv'],
    });
    mockedDestinationData = {
      globals: { network: 'mainnet' },
      me: {
        id: 'mocked-user-id',
        defaultAccount: {
          id: 'mocked-account-id',
          wallets: [{ id: 'btc-wallet-id' }],
        },
        contacts: [],
      },
    };
  });

  const createLnurlPayParams = (identifier: string): LnUrlPayServiceResponse => ({
    callback: 'https://example.com/callback',
    fixed: true,
    min: 0 as Satoshis,
    max: 2000 as Satoshis,
    domain: 'example.com',
    metadata: [
      ['text/plain', 'description'],
      ['image/png;base64', 'base64EncodedImage'],
    ],
    metadataHash: 'mocked_metadata_hash',
    identifier,
    description: 'mocked_description',
    image: 'mocked_image_url',
    commentAllowed: 140,
    rawData: {},
  });

  const createUsernameDoesNotExistResult = (handle: string): ParseDestinationResult => {
    const invalidPaymentDestination: ParsedPaymentDestination = {
      valid: false,
      paymentType: PaymentType.Intraledger,
      invalidReason: InvalidIntraledgerReason.WrongDomain,
      handle,
    };

    return {
      valid: false,
      invalidReason: InvalidDestinationReason.UsernameDoesNotExist,
      invalidPaymentDestination,
    };
  };

  const createInvalidAmountResult = (): ParseDestinationResult => {
    const invalidPaymentDestination: ParsedPaymentDestination = {
      valid: false,
      paymentType: PaymentType.Onchain,
      invalidReason: InvalidOnchainDestinationReason.InvalidAmount,
    };

    return {
      valid: false,
      invalidReason: InvalidDestinationReason.InvalidAmount,
      invalidPaymentDestination,
    };
  };

  const createOwnOnchainAddressResult = (): ParseDestinationResult => ({
    valid: false,
    invalidReason: InvalidDestinationReason.OwnOnchainAddress,
    invalidPaymentDestination: {
      valid: true,
      paymentType: PaymentType.Onchain,
      address: 'bc1pown',
    },
  });

  it.each([
    {
      name: 'shows confirm modal for a new phone destination',
      contacts: [],
      shouldShowModal: true,
    },
    {
      name: 'does not show confirm modal for a known phone destination',
      contacts: [
        {
          id: 'contact-id',
          handle: '+50370000000',
          username: '+50370000000',
          alias: null,
          transactionsCount: 1,
        },
      ],
      shouldShowModal: false,
    },
  ])('$name', async ({ contacts, shouldShowModal }) => {
    mockedDestinationData = {
      ...mockedDestinationData,
      me: {
        ...mockedDestinationData.me,
        contacts,
      },
    };

    parseDestinationMock.mockResolvedValue({
      valid: true,
      destinationDirection: DestinationDirection.Send,
      validDestination: {
        valid: true,
        paymentType: PaymentType.Lnurl,
        lnurl: 'lnurl',
        isMerchant: false,
        lnurlParams: createLnurlPayParams('+50370000000'),
      },
      createPaymentDetail: jest.fn(),
    });

    await render(
      <ContextForScreen>
        <SendBitcoinDestinationScreen route={sendBitcoinDestination} />
      </ContextForScreen>,
    );

    await fireEvent.changeText(screen.getByLabelText(LL.common.phoneNumber()), '70000000');
    await flushAsync();
    await fireEvent.press(screen.getByLabelText(LL.common.next()));
    await flushAsync();

    const modalTitle = LL.SendBitcoinDestinationScreen.confirmUsernameModal.title();

    if (shouldShowModal) {
      expect(await screen.findByText(modalTitle)).toBeTruthy();
      await settleModalAnimations();
      return;
    }
    expect(screen.queryByText(modalTitle)).toBeNull();

    await flushEffects();
  });

  it('strips domain from LNURL identifier to prevent doubled @blink.sv in confirm modal', async () => {
    parseDestinationMock.mockResolvedValue({
      valid: true,
      destinationDirection: DestinationDirection.Send,
      validDestination: {
        valid: true,
        paymentType: PaymentType.Lnurl,
        lnurl: 'lnurl',
        isMerchant: false,
        lnurlParams: createLnurlPayParams('+50370000000@blink.sv'),
      },
      createPaymentDetail: jest.fn(),
    });

    await render(
      <ContextForScreen>
        <SendBitcoinDestinationScreen route={sendBitcoinDestination} />
      </ContextForScreen>,
    );

    await fireEvent.changeText(screen.getByLabelText(LL.common.phoneNumber()), '70000000');
    await flushAsync();
    await fireEvent.press(screen.getByLabelText(LL.common.next()));
    await flushAsync();

    expect(
      await screen.findByText(LL.SendBitcoinDestinationScreen.confirmUsernameModal.title()),
    ).toBeTruthy();

    // The checkbox label should show +50370000000@blink.sv (single domain),
    // NOT +50370000000@blink.sv@blink.sv (doubled domain)
    expect(
      screen.getByLabelText(
        LL.SendBitcoinDestinationScreen.confirmUsernameModal.checkBox({
          lnAddress: '+50370000000@blink.sv',
        }),
      ),
    ).toBeTruthy();

    await settleModalAnimations();
  });

  it.each([
    {
      name: 'shows invalid phone error for malformed numbers',
      input: '123',
      shouldCallParse: false,
      expectedError: 'invalid',
    },
    {
      name: 'accepts valid phone numbers',
      input: '70000000',
      shouldCallParse: true,
      expectedError: 'none',
    },
  ])('$name', async ({ input, shouldCallParse, expectedError }) => {
    parseDestinationMock.mockResolvedValue({
      valid: true,
      destinationDirection: DestinationDirection.Send,
      validDestination: {
        valid: true,
        paymentType: PaymentType.Lnurl,
        lnurl: 'lnurl',
        isMerchant: false,
        lnurlParams: createLnurlPayParams(input),
      },
      createPaymentDetail: jest.fn(),
    });

    await render(
      <ContextForScreen>
        <SendBitcoinDestinationScreen route={sendBitcoinDestination} />
      </ContextForScreen>,
    );

    await fireEvent.changeText(screen.getByLabelText(LL.common.phoneNumber()), input);
    await flushAsync();
    await fireEvent.press(screen.getByLabelText(LL.common.next()));

    await flushAsync();

    if (expectedError === 'invalid') {
      expect(
        await screen.findByText(LL.SendBitcoinDestinationScreen.invalidPhoneNumber()),
      ).toBeTruthy();
    }
    if (expectedError === 'none') {
      expect(screen.queryByText(LL.SendBitcoinDestinationScreen.invalidPhoneNumber())).toBeNull();
    }
    if (shouldCallParse) {
      expect(parseDestinationMock).toHaveBeenCalled();
      await flushEffects();
      return;
    }
    expect(parseDestinationMock).not.toHaveBeenCalled();

    await flushEffects();
  });

  it.each([
    {
      name: 'rejects phone numbers in the search input',
      input: '123456',
      expectPhoneNotAllowed: true,
    },
    {
      name: 'accepts usernames in the search input',
      input: 'newuser',
      expectPhoneNotAllowed: false,
    },
    {
      // https://github.com/blinkbitcoin/blink-wip/issues/917 — the local part
      // is a valid phone number for the detected country (SV in this suite),
      // but user@domain input must be treated as a lightning address
      name: 'accepts lightning addresses whose local part is a valid phone number',
      input: '70000000@bitzed.xyz',
      expectPhoneNotAllowed: false,
    },
    {
      name: 'accepts lightning addresses with alphanumeric local parts',
      input: 'u66474248@rurbit.mooo.com',
      expectPhoneNotAllowed: false,
    },
  ])('$name', async ({ input, expectPhoneNotAllowed }) => {
    parseDestinationMock.mockResolvedValue({
      valid: true,
      destinationDirection: DestinationDirection.Send,
      validDestination: {
        valid: true,
        paymentType: PaymentType.Intraledger,
        handle: input,
        walletId: 'wallet-id',
      },
      createPaymentDetail: jest.fn(),
    });

    await render(
      <ContextForScreen>
        <SendBitcoinDestinationScreen route={sendBitcoinDestination} />
      </ContextForScreen>,
    );

    await fireEvent.changeText(screen.getByLabelText(LL.SendBitcoinScreen.placeholder()), input);
    await fireEvent.press(screen.getByLabelText(LL.common.next()));

    await flushAsync();

    const phoneNotAllowed = LL.SendBitcoinDestinationScreen.phoneNotAllowed();

    if (expectPhoneNotAllowed) {
      expect(await screen.findByText(phoneNotAllowed)).toBeTruthy();
      expect(parseDestinationMock).not.toHaveBeenCalled();
      await flushEffects();
      return;
    }
    expect(screen.queryByText(phoneNotAllowed)).toBeNull();
    expect(parseDestinationMock).toHaveBeenCalled();

    await flushEffects();
  });

  it('routes a tapped phone-number contact into the phone flow', async () => {
    mockedDestinationData = {
      ...mockedDestinationData,
      me: {
        ...mockedDestinationData.me,
        contacts: [
          {
            id: 'contact-id',
            handle: '+50370000000',
            username: '+50370000000',
            alias: null,
            transactionsCount: 1,
          },
        ],
      },
    };
    parseDestinationMock.mockResolvedValue({
      valid: true,
      destinationDirection: DestinationDirection.Send,
      validDestination: {
        valid: true,
        paymentType: PaymentType.Lnurl,
        lnurl: 'lnurl',
        isMerchant: false,
        lnurlParams: createLnurlPayParams('+50370000000'),
      },
      createPaymentDetail: jest.fn(),
    });

    await render(
      <ContextForScreen>
        <SendBitcoinDestinationScreen route={sendBitcoinDestination} />
      </ContextForScreen>,
    );
    await flushAsync();

    await fireEvent.press(screen.getByText('+50370000000@blink.sv'));
    await flushAsync();

    // the phone contact is validated as its international phone number,
    // not as handle@domain
    expect(parseDestinationMock).toHaveBeenCalledWith(
      expect.objectContaining({ rawInput: '+50370000000' }),
    );
  });

  it('treats a tapped lightning-address contact as a lightning address', async () => {
    mockedDestinationData = {
      ...mockedDestinationData,
      me: {
        ...mockedDestinationData.me,
        contacts: [
          {
            id: 'contact-id',
            handle: '70000000@bitzed.xyz',
            username: null,
            alias: null,
            transactionsCount: 1,
          },
        ],
      },
    };
    parseDestinationMock.mockResolvedValue({
      valid: true,
      destinationDirection: DestinationDirection.Send,
      validDestination: {
        valid: true,
        paymentType: PaymentType.Lnurl,
        lnurl: 'lnurl',
        isMerchant: false,
        lnurlParams: createLnurlPayParams('70000000@bitzed.xyz'),
      },
      createPaymentDetail: jest.fn(),
    });

    await render(
      <ContextForScreen>
        <SendBitcoinDestinationScreen route={sendBitcoinDestination} />
      </ContextForScreen>,
    );
    await flushAsync();

    await fireEvent.press(screen.getByText('70000000@bitzed.xyz'));
    await flushAsync();

    // the phone-valid local part must not divert the contact into the phone flow
    expect(parseDestinationMock).toHaveBeenCalledWith(
      expect.objectContaining({ rawInput: '70000000@bitzed.xyz' }),
    );
  });

  it('validates a lightning address handed over via route params as a destination', async () => {
    parseDestinationMock.mockResolvedValue({
      valid: true,
      destinationDirection: DestinationDirection.Send,
      validDestination: {
        valid: true,
        paymentType: PaymentType.Lnurl,
        lnurl: 'lnurl',
        isMerchant: false,
        lnurlParams: createLnurlPayParams('70000000@bitzed.xyz'),
      },
      createPaymentDetail: jest.fn(),
    });

    const { rerender } = await render(
      <ContextForScreen>
        <SendBitcoinDestinationScreen route={sendBitcoinDestination} />
      </ContextForScreen>,
    );
    // let the phone input publish its detected country before the param arrives,
    // mirroring a QR scan handoff on a fully mounted screen
    await flushAsync();

    await rerender(
      <ContextForScreen>
        <SendBitcoinDestinationScreen
          route={{
            ...sendBitcoinDestination,
            params: { payment: '70000000@bitzed.xyz', username: '' },
          }}
        />
      </ContextForScreen>,
    );
    await flushAsync();

    expect(parseDestinationMock).toHaveBeenCalledWith(
      expect.objectContaining({ rawInput: '70000000@bitzed.xyz' }),
    );
  });

  it('routes a phone number handed over via route params to the phone input', async () => {
    const { rerender } = await render(
      <ContextForScreen>
        <SendBitcoinDestinationScreen route={sendBitcoinDestination} />
      </ContextForScreen>,
    );
    await flushAsync();

    await rerender(
      <ContextForScreen>
        <SendBitcoinDestinationScreen
          route={{
            ...sendBitcoinDestination,
            params: { payment: '+50370000000', username: '' },
          }}
        />
      </ContextForScreen>,
    );
    await flushAsync();

    expect(parseDestinationMock).not.toHaveBeenCalled();
    // the phone input shows the national number; +503 lives in the country picker
    expect(screen.getByLabelText(LL.common.phoneNumber()).props.value).toBe('70000000');
  });

  it.each([
    {
      name: 'shows username does not exist error',
      input: 'missinguser',
      result: createUsernameDoesNotExistResult('missinguser'),
      expectedText: (ll: ReturnType<typeof i18nObject>) =>
        ll.SendBitcoinDestinationScreen.usernameDoesNotExist({
          lnAddress: 'missinguser@blink.sv',
          bankName: 'Blink',
        }),
    },
    {
      name: 'shows invalid amount error',
      input: 'btc:invalid',
      result: createInvalidAmountResult(),
      expectedText: (ll: ReturnType<typeof i18nObject>) =>
        ll.SendBitcoinDestinationScreen.invalidAmount(),
    },
    {
      name: "shows the on-chain self-payment error for the wallet's own address",
      input: 'bc1pown',
      result: createOwnOnchainAddressResult(),
      expectedText: (ll: ReturnType<typeof i18nObject>) =>
        ll.SendBitcoinDestinationScreen.ownOnchainAddress(),
    },
  ])('$name', async ({ input, result, expectedText }) => {
    parseDestinationMock.mockResolvedValue(result);

    await render(
      <ContextForScreen>
        <SendBitcoinDestinationScreen route={sendBitcoinDestination} />
      </ContextForScreen>,
    );

    await fireEvent.changeText(screen.getByLabelText(LL.SendBitcoinScreen.placeholder()), input);
    await fireEvent.press(screen.getByLabelText(LL.common.next()));

    await flushAsync();

    expect(await screen.findByText(expectedText(LL))).toBeTruthy();
  });

  it('starts screen reader focus on the destination field', async () => {
    // react-native's jest mocks: no screen reader by default, and no focus sent.
    const isScreenReaderEnabled = jest.mocked(AccessibilityInfo.isScreenReaderEnabled);
    const sendAccessibilityEvent = jest.mocked(AccessibilityInfo.sendAccessibilityEvent);
    isScreenReaderEnabled.mockResolvedValue(true);

    await render(
      <ContextForScreen>
        <SendBitcoinDestinationScreen route={sendBitcoinDestination} />
      </ContextForScreen>,
    );
    await act(
      () =>
        new Promise<void>((resolve) => {
          setTimeout(resolve, INITIAL_FOCUS_DELAY_MS + 50);
        }),
    );

    const focused = sendAccessibilityEvent.mock.calls.map(
      ([node, event]) =>
        event === 'focus' &&
        (node as unknown as { props: { accessibilityLabel?: string } }).props.accessibilityLabel,
    );
    expect(focused).toEqual([LL.SendBitcoinScreen.placeholder()]);
    isScreenReaderEnabled.mockResolvedValue(false);
  });

  it('validates clipboard content when pasting into the search input', async () => {
    parseDestinationMock.mockResolvedValue({
      valid: true,
      destinationDirection: DestinationDirection.Send,
      validDestination: {
        valid: true,
        paymentType: PaymentType.Intraledger,
        handle: 'clipboard',
        walletId: 'wallet-id',
      },
      createPaymentDetail: jest.fn(),
    });

    await render(
      <ContextForScreen>
        <SendBitcoinDestinationScreen route={sendBitcoinDestination} />
      </ContextForScreen>,
    );

    const searchResponder = getResponderByLabel(LL.SendBitcoinScreen.placeholder());
    const pasteButton = within(searchResponder).getByText(LL.common.paste());
    await fireEvent.press(pasteButton);

    await flushAsync();
    await flushAsync();

    expect(parseDestinationMock).toHaveBeenCalledWith(
      expect.objectContaining({ rawInput: 'clipboard', displayCurrency: 'USD' }),
    );

    await flushEffects();
  });

  it('trims pasted clipboard content before validating', async () => {
    // distinct from the module mock's default "clipboard" so a missing Once
    // override cannot satisfy the assertions below
    jest.mocked(Clipboard.getString).mockResolvedValueOnce('\t paddedclip \n');
    parseDestinationMock.mockResolvedValue({
      valid: true,
      destinationDirection: DestinationDirection.Send,
      validDestination: {
        valid: true,
        paymentType: PaymentType.Intraledger,
        handle: 'paddedclip',
        walletId: 'wallet-id',
      },
      createPaymentDetail: jest.fn(),
    });

    await render(
      <ContextForScreen>
        <SendBitcoinDestinationScreen route={sendBitcoinDestination} />
      </ContextForScreen>,
    );

    const searchResponder = getResponderByLabel(LL.SendBitcoinScreen.placeholder());
    const pasteButton = within(searchResponder).getByText(LL.common.paste());
    await fireEvent.press(pasteButton);

    await flushAsync();
    await flushAsync();

    expect(parseDestinationMock).toHaveBeenCalledWith(
      expect.objectContaining({ rawInput: 'paddedclip' }),
    );
    // the input box shows the cleaned value, not the raw clipboard content
    expect(screen.getByLabelText(LL.SendBitcoinScreen.placeholder()).props.value).toBe(
      'paddedclip',
    );

    await flushEffects();
    await settleModalAnimations();
  });

  it('trims a typed destination with surrounding whitespace when pressing next', async () => {
    parseDestinationMock.mockResolvedValue({
      valid: true,
      destinationDirection: DestinationDirection.Send,
      validDestination: {
        valid: true,
        paymentType: PaymentType.Intraledger,
        handle: 'alice',
        walletId: 'wallet-id',
      },
      createPaymentDetail: jest.fn(),
    });

    await render(
      <ContextForScreen>
        <SendBitcoinDestinationScreen route={sendBitcoinDestination} />
      </ContextForScreen>,
    );

    await fireEvent.changeText(
      screen.getByLabelText(LL.SendBitcoinScreen.placeholder()),
      '  alice  ',
    );
    await fireEvent.press(screen.getByLabelText(LL.common.next()));

    await flushAsync();
    await flushAsync();

    expect(parseDestinationMock).toHaveBeenCalledWith(
      expect.objectContaining({ rawInput: 'alice' }),
    );
    // the valid result must survive the reducer's unparsedDestination echo
    // check even though state still holds the untrimmed typed value — the
    // confirm-username modal appearing proves it was not silently dropped
    expect(
      await screen.findByText(LL.SendBitcoinDestinationScreen.confirmUsernameModal.title()),
    ).toBeTruthy();

    await settleModalAnimations();
  });

  it('navigates merchant choices to the merchant selection screen', async () => {
    const merchants = [
      {
        id: 'blink-boltz-usdc-arbitrum',
        lnurl: '0x52908400098527886E0F7030069857D2E4169EE7+USDC+Arbitrum@swap.blink.sv',
        category: 'swap' as const,
        title: 'USDC Arbitrum',
        description: 'Swap sats to USDC on Arbitrum',
        companyName: 'Boltz',
        termsUrl: 'https://boltz.exchange/terms',
      },
      {
        id: 'blink-boltz-usdt-ethereum',
        lnurl: '0x52908400098527886E0F7030069857D2E4169EE7+USDT+Ethereum@swap.blink.sv',
        category: 'swap' as const,
        title: 'USDT Ethereum',
        description: 'Swap sats to USDT on Ethereum',
        companyName: 'Boltz',
        termsUrl: 'https://boltz.exchange/terms',
      },
    ];

    parseDestinationMock.mockResolvedValue({
      valid: true,
      destinationDirection: DestinationDirection.Send,
      validDestination: {
        paymentType: 'merchant',
        merchants,
      },
    } as ParseDestinationResult);

    await render(
      <ContextForScreen>
        <SendBitcoinDestinationScreen route={sendBitcoinDestination} />
      </ContextForScreen>,
    );

    await fireEvent.changeText(
      screen.getByLabelText(LL.SendBitcoinScreen.placeholder()),
      '0x52908400098527886E0F7030069857D2E4169EE7',
    );
    await fireEvent.press(screen.getByLabelText(LL.common.next()));

    await flushAsync();

    expect(mockNavigate).toHaveBeenCalledWith('merchantSelection', { merchants });
    expect(mockReplace).not.toHaveBeenCalledWith('merchantSelection', expect.anything());
    expect(mockNavigate).not.toHaveBeenCalledWith('sendBitcoinDetails', expect.anything());
  });

  it.each([
    {
      name: 'switches focus to phone when tapping paste on the disabled phone input',
      triggerLabel: 'phone',
      initialInputLabel: 'search',
      initialValue: 'alice',
      expectedClearedLabel: 'search',
    },
    {
      name: 'switches focus to search when tapping paste on the disabled search input',
      triggerLabel: 'search',
      initialInputLabel: 'phone',
      initialValue: '70000000',
      expectedClearedLabel: 'phone',
    },
  ])('$name', async ({ triggerLabel, initialInputLabel, initialValue, expectedClearedLabel }) => {
    await render(
      <ContextForScreen>
        <SendBitcoinDestinationScreen route={sendBitcoinDestination} />
      </ContextForScreen>,
    );

    const searchInput = screen.getByLabelText(LL.SendBitcoinScreen.placeholder());
    const phoneInput = screen.getByLabelText(LL.common.phoneNumber());

    if (initialInputLabel === 'search') {
      await fireEvent.changeText(searchInput, initialValue);
    }
    if (initialInputLabel === 'phone') {
      await fireEvent.changeText(phoneInput, initialValue);
    }

    await flushAsync();

    const responderLabel =
      triggerLabel === 'search' ? LL.SendBitcoinScreen.placeholder() : LL.common.phoneNumber();
    const responder = getResponderByLabel(responderLabel);

    await fireEvent(responder, 'onResponderRelease');

    await flushAsync();

    if (expectedClearedLabel === 'search') {
      expect(searchInput.props.value).toBe('');
      return;
    }
    expect(phoneInput.props.value).toBe('');
  });

  it('shows confirm modal only once for the same destination', async () => {
    const handle = 'newuser';
    const lnAddress = `${handle}@blink.sv`;

    parseDestinationMock.mockResolvedValue({
      valid: true,
      destinationDirection: DestinationDirection.Send,
      validDestination: {
        valid: true,
        paymentType: PaymentType.Intraledger,
        handle,
        walletId: 'wallet-id',
      },
      createPaymentDetail: jest.fn(),
    });

    await render(
      <ContextForScreen>
        <SendBitcoinDestinationScreen route={sendBitcoinDestination} />
      </ContextForScreen>,
    );

    await fireEvent.changeText(screen.getByLabelText(LL.SendBitcoinScreen.placeholder()), handle);
    await fireEvent.press(screen.getByLabelText(LL.common.next()));

    await flushAsync();

    expect(
      await screen.findByText(LL.SendBitcoinDestinationScreen.confirmUsernameModal.title()),
    ).toBeTruthy();

    await fireEvent.press(
      screen.getByLabelText(
        LL.SendBitcoinDestinationScreen.confirmUsernameModal.checkBox({
          lnAddress,
        }),
      ),
    );
    await fireEvent.press(
      screen.getByLabelText(LL.SendBitcoinDestinationScreen.confirmUsernameModal.confirmButton()),
    );

    await flushAsync();

    await fireEvent.press(screen.getByLabelText(LL.common.next()));

    await flushAsync();

    expect(
      screen.queryByText(LL.SendBitcoinDestinationScreen.confirmUsernameModal.title()),
    ).toBeNull();

    await settleModalAnimations();
  });

  it('shows confirm modal again for a different destination', async () => {
    const firstHandle = 'newuser';
    const secondHandle = 'anotheruser';

    parseDestinationMock.mockImplementation(({ rawInput }) =>
      Promise.resolve({
        valid: true,
        destinationDirection: DestinationDirection.Send,
        validDestination: {
          valid: true,
          paymentType: PaymentType.Intraledger,
          handle: rawInput,
          walletId: 'wallet-id',
        },
        createPaymentDetail: jest.fn(),
      }),
    );

    await render(
      <ContextForScreen>
        <SendBitcoinDestinationScreen route={sendBitcoinDestination} />
      </ContextForScreen>,
    );

    await fireEvent.changeText(
      screen.getByLabelText(LL.SendBitcoinScreen.placeholder()),
      firstHandle,
    );
    await fireEvent.press(screen.getByLabelText(LL.common.next()));

    await flushAsync();

    await fireEvent.press(
      screen.getByLabelText(
        LL.SendBitcoinDestinationScreen.confirmUsernameModal.checkBox({
          lnAddress: `${firstHandle}@blink.sv`,
        }),
      ),
    );
    await fireEvent.press(
      screen.getByLabelText(LL.SendBitcoinDestinationScreen.confirmUsernameModal.confirmButton()),
    );

    await fireEvent.changeText(
      screen.getByLabelText(LL.SendBitcoinScreen.placeholder()),
      secondHandle,
    );
    await fireEvent.press(screen.getByLabelText(LL.common.next()));

    await flushAsync();

    expect(
      await screen.findByText(LL.SendBitcoinDestinationScreen.confirmUsernameModal.title()),
    ).toBeTruthy();

    await settleModalAnimations();
  });

  it('does not show confirm modal for a known contact', async () => {
    const knownHandle = 'existinguser';
    mockedDestinationData = {
      ...mockedDestinationData,
      me: {
        ...mockedDestinationData.me,
        contacts: [
          {
            id: 'contact-id',
            handle: knownHandle,
            username: knownHandle,
            alias: null,
            transactionsCount: 1,
          },
        ],
      },
    };
    parseDestinationMock.mockResolvedValue({
      valid: true,
      destinationDirection: DestinationDirection.Send,
      validDestination: {
        valid: true,
        paymentType: PaymentType.Intraledger,
        handle: knownHandle,
        walletId: 'wallet-id',
      },
      createPaymentDetail: jest.fn(),
    });

    await render(
      <ContextForScreen>
        <SendBitcoinDestinationScreen route={sendBitcoinDestination} />
      </ContextForScreen>,
    );

    await fireEvent.changeText(
      screen.getByLabelText(LL.SendBitcoinScreen.placeholder()),
      knownHandle,
    );
    await fireEvent.press(screen.getByLabelText(LL.common.next()));

    await flushAsync();

    expect(
      screen.queryByText(LL.SendBitcoinDestinationScreen.confirmUsernameModal.title()),
    ).toBeNull();
  });

  it('requires confirmation checkbox before enabling confirm button', async () => {
    const handle = 'newuser';
    const lnAddress = `${handle}@blink.sv`;

    parseDestinationMock.mockResolvedValue({
      valid: true,
      destinationDirection: DestinationDirection.Send,
      validDestination: {
        valid: true,
        paymentType: PaymentType.Intraledger,
        handle,
        walletId: 'wallet-id',
      },
      createPaymentDetail: jest.fn(),
    });

    await render(
      <ContextForScreen>
        <SendBitcoinDestinationScreen route={sendBitcoinDestination} />
      </ContextForScreen>,
    );

    await fireEvent.changeText(screen.getByLabelText(LL.SendBitcoinScreen.placeholder()), handle);
    await fireEvent.press(screen.getByLabelText(LL.common.next()));

    await flushAsync();

    await fireEvent.press(
      screen.getByLabelText(LL.SendBitcoinDestinationScreen.confirmUsernameModal.confirmButton()),
    );

    expect(
      await screen.findByText(LL.SendBitcoinDestinationScreen.confirmUsernameModal.title()),
    ).toBeTruthy();

    await fireEvent.press(
      screen.getByLabelText(
        LL.SendBitcoinDestinationScreen.confirmUsernameModal.checkBox({
          lnAddress,
        }),
      ),
    );

    await fireEvent.press(
      screen.getByLabelText(LL.SendBitcoinDestinationScreen.confirmUsernameModal.confirmButton()),
    );

    expect(
      screen.queryByText(LL.SendBitcoinDestinationScreen.confirmUsernameModal.title()),
    ).toBeNull();

    await settleModalAnimations();
  });

  describe('deep link payment processing (processedPaymentRef)', () => {
    const createRouteWithPayment = (payment: string) =>
      ({
        ...sendBitcoinDestination,
        params: {
          ...sendBitcoinDestination.params,
          payment,
        },
      }) as typeof sendBitcoinDestination;

    const setupParseDestinationMock = (mock: jest.MockedFunction<typeof parseDestination>) => {
      mock.mockResolvedValue({
        valid: true,
        destinationDirection: DestinationDirection.Send,
        validDestination: {
          valid: true,
          paymentType: PaymentType.Intraledger,
          handle: 'testuser',
          walletId: 'wallet-id',
        },
        createPaymentDetail: jest.fn(),
      });
    };

    it('processes route.params.payment on initial render', async () => {
      setupParseDestinationMock(parseDestinationMock);

      const route = createRouteWithPayment('lnurl1testpayment123');

      await render(
        <ContextForScreen>
          <SendBitcoinDestinationScreen route={route} />
        </ContextForScreen>,
      );

      await flushAsync();

      expect(parseDestinationMock).toHaveBeenCalledWith(
        expect.objectContaining({ rawInput: 'lnurl1testpayment123' }),
      );
      expect(parseDestinationMock).toHaveBeenCalledTimes(1);

      await settleModalAnimations();
    });

    /** A caller that already judged which wallet can pay names it; the details step
     *  seeds from it instead of the flow's default. */
    it('hands the requested sending wallet on to the details step', async () => {
      /** An invoice, which goes straight to the details step; a handle would stop at
       *  the username confirmation first. */
      parseDestinationMock.mockResolvedValue({
        valid: true,
        destinationDirection: DestinationDirection.Send,
        validDestination: {
          valid: true,
          paymentType: PaymentType.Lightning,
          paymentRequest: 'lnbc1testpayment123',
        },
        createPaymentDetail: jest.fn(),
      } as unknown as ParseDestinationResult);

      const route = {
        ...sendBitcoinDestination,
        params: {
          ...sendBitcoinDestination.params,
          payment: 'lnbc1testpayment123',
          sendingWalletId: 'wallet-usd',
        },
      } as unknown as typeof sendBitcoinDestination;

      await render(
        <ContextForScreen>
          <SendBitcoinDestinationScreen route={route} />
        </ContextForScreen>,
      );

      await flushAsync();

      expect(mockNavigate).toHaveBeenCalledWith(
        'sendBitcoinDetails',
        expect.objectContaining({ sendingWalletId: 'wallet-usd' }),
      );

      await settleModalAnimations();
    });

    it('processes the selected merchant lnurl from route params, not the unresolved input', async () => {
      setupParseDestinationMock(parseDestinationMock);

      const selectedLnurl =
        '0x52908400098527886E0F7030069857D2E4169EE7+USDC+Arbitrum@swap.blink.sv';
      const unresolvedInput = '0x52908400098527886E0F7030069857D2E4169EE7';

      await render(
        <ContextForScreen>
          <SendBitcoinDestinationScreen route={createRouteWithPayment(selectedLnurl)} />
        </ContextForScreen>,
      );

      await flushAsync();

      expect(parseDestinationMock).toHaveBeenCalledWith(
        expect.objectContaining({ rawInput: selectedLnurl }),
      );
      expect(parseDestinationMock).not.toHaveBeenCalledWith(
        expect.objectContaining({ rawInput: unresolvedInput }),
      );

      await settleModalAnimations();
    });

    it('does NOT re-process when re-rendered with the same payment param', async () => {
      setupParseDestinationMock(parseDestinationMock);

      const route = createRouteWithPayment('lnurl1testpayment123');

      const { rerender } = await render(
        <ContextForScreen>
          <SendBitcoinDestinationScreen route={route} />
        </ContextForScreen>,
      );

      await flushAsync();

      expect(parseDestinationMock).toHaveBeenCalledTimes(1);

      parseDestinationMock.mockClear();

      // Re-render with the exact same payment value
      await rerender(
        <ContextForScreen>
          <SendBitcoinDestinationScreen route={createRouteWithPayment('lnurl1testpayment123')} />
        </ContextForScreen>,
      );

      await flushAsync();

      // The processedPaymentRef should prevent re-processing
      expect(parseDestinationMock).not.toHaveBeenCalled();

      await settleModalAnimations();
    });

    it('processes a NEW payment param after a previous one', async () => {
      setupParseDestinationMock(parseDestinationMock);

      const route = createRouteWithPayment('lnurl1first');

      const { rerender } = await render(
        <ContextForScreen>
          <SendBitcoinDestinationScreen route={route} />
        </ContextForScreen>,
      );

      await flushAsync();

      expect(parseDestinationMock).toHaveBeenCalledWith(
        expect.objectContaining({ rawInput: 'lnurl1first' }),
      );
      expect(parseDestinationMock).toHaveBeenCalledTimes(1);

      parseDestinationMock.mockClear();

      // Re-render with a DIFFERENT payment value
      await rerender(
        <ContextForScreen>
          <SendBitcoinDestinationScreen route={createRouteWithPayment('lnurl1second')} />
        </ContextForScreen>,
      );

      await flushAsync();

      // The new payment should be processed
      expect(parseDestinationMock).toHaveBeenCalledWith(
        expect.objectContaining({ rawInput: 'lnurl1second' }),
      );
      expect(parseDestinationMock).toHaveBeenCalledTimes(1);

      await settleModalAnimations();
    });
  });
});
describe('SendBitcoinDestinationScreen paste buttons', () => {
  let LL: ReturnType<typeof i18nObject>;
  const parseDestinationMock = parseDestination as jest.MockedFunction<typeof parseDestination>;

  beforeEach(() => {
    jest.clearAllMocks();
    loadLocale('en');
    LL = i18nObject('en');
  });

  it('search paste button works when phone input is active', async () => {
    parseDestinationMock.mockResolvedValue({
      valid: true,
      destinationDirection: DestinationDirection.Send,
      validDestination: {
        valid: true,
        paymentType: PaymentType.Intraledger,
        handle: 'clipboard',
        walletId: 'wallet-id',
      },
      createPaymentDetail: jest.fn(),
    });

    await render(
      <ContextForScreen>
        <SendBitcoinDestinationScreen route={sendBitcoinDestination} />
      </ContextForScreen>,
    );

    await fireEvent.changeText(screen.getByLabelText(LL.common.phoneNumber()), '70000000');
    await flushAsync();

    const searchResponder = getResponderByLabel(LL.SendBitcoinScreen.placeholder());
    const pasteButton = within(searchResponder).getByText(LL.common.paste());
    await fireEvent.press(pasteButton);
    await flushAsync();
    await flushAsync();

    expect(parseDestinationMock).toHaveBeenCalledWith(
      expect.objectContaining({ rawInput: 'clipboard' }),
    );

    await flushEffects();
  });

  it('phone paste button works when search input is active', async () => {
    jest.mocked(Clipboard.getString).mockResolvedValueOnce('+50370000000');

    await render(
      <ContextForScreen>
        <SendBitcoinDestinationScreen route={sendBitcoinDestination} />
      </ContextForScreen>,
    );

    const pasteButtons = screen.getAllByText(LL.common.paste());
    const phonePasteButton = pasteButtons[1];

    await fireEvent.press(phonePasteButton);
    await flushAsync();
    await flushAsync();

    expect(screen.getByLabelText(LL.common.phoneNumber()).props.value).toBeTruthy();

    await flushEffects();
  });

  it('keeps the search placeholder to one line, cut off at the end', async () => {
    await render(
      <ContextForScreen>
        <SendBitcoinDestinationScreen route={sendBitcoinDestination} />
      </ContextForScreen>,
    );

    const placeholder = screen.getByText(LL.SendBitcoinScreen.placeholder());
    expect(placeholder.props.numberOfLines).toBe(1);
    expect(placeholder.props.ellipsizeMode).toBe('tail');

    await flushEffects();
  });

  it('renders both paste labels in the bold face', async () => {
    await render(
      <ContextForScreen>
        <SendBitcoinDestinationScreen route={sendBitcoinDestination} />
      </ContextForScreen>,
    );

    const pasteLabels = screen.getAllByText(LL.common.paste());
    expect(pasteLabels).toHaveLength(2);
    pasteLabels.forEach((label) => {
      expect(StyleSheet.flatten(label.props.style)).toMatchObject({
        fontFamily: 'SourceSansPro-Bold',
      });
    });

    await flushEffects();
  });

  describe('lnurlDomains gate by active wallet type', () => {
    beforeEach(() => {
      // mockReturnValue overrides survive jest.clearAllMocks(); reset to default.
      useActiveWalletMock.mockReturnValue({
        isSelfCustodial: false,
        isReady: true,
        needsBackendAuth: false,
        wallets: activeWalletWallets,
        status: 'ready',
        accountType: 'Custodial',
      });
      useSelfCustodialWalletMock.mockReturnValue({ sdk: undefined });
      useScanContextMock.mockReturnValue({
        myWalletIds: ['btc-wallet-id'],
        bitcoinNetwork: 'mainnet',
        lnurlDomains: ['blink.sv', 'blink.sv', 'pay.blink.sv', 'pay.bbw.sv'],
      });
    });

    const triggerParseDestination = async () => {
      jest.mocked(Clipboard.getString).mockResolvedValueOnce('alice@example.com');
      const searchResponder = getResponderByLabel(LL.SendBitcoinScreen.placeholder());
      const pasteButton = within(searchResponder).getByText(LL.common.paste());
      await fireEvent.press(pasteButton);
      await flushAsync();
      await flushAsync();
    };

    it('forwards adapter lnurlDomains=[] from useScanContext (self-custodial)', async () => {
      useActiveWalletMock.mockReturnValue({
        isSelfCustodial: true,
        isReady: true,
        needsBackendAuth: false,
        wallets: activeWalletWallets,
        status: 'ready',
        accountType: 'SelfCustodial',
      });
      useScanContextMock.mockReturnValue({
        myWalletIds: ['btc-wallet-id'],
        bitcoinNetwork: 'mainnet',
        lnurlDomains: [],
      });
      parseDestinationMock.mockResolvedValue({
        valid: false,
        invalidReason: InvalidDestinationReason.UsernameDoesNotExist,
        invalidPaymentDestination: {
          valid: false,
          paymentType: PaymentType.Intraledger,
          invalidReason: InvalidIntraledgerReason.WrongDomain,
          handle: 'alice@example.com',
        },
      });

      await render(
        <ContextForScreen>
          <SendBitcoinDestinationScreen route={sendBitcoinDestination} />
        </ContextForScreen>,
      );
      await triggerParseDestination();

      expect(parseDestinationMock).toHaveBeenCalledWith(
        expect.objectContaining({ lnurlDomains: [] }),
      );
    });

    it('forwards adapter lnurlDomains from useScanContext (custodial)', async () => {
      parseDestinationMock.mockResolvedValue({
        valid: false,
        invalidReason: InvalidDestinationReason.UsernameDoesNotExist,
        invalidPaymentDestination: {
          valid: false,
          paymentType: PaymentType.Intraledger,
          invalidReason: InvalidIntraledgerReason.WrongDomain,
          handle: 'alice@example.com',
        },
      });

      await render(
        <ContextForScreen>
          <SendBitcoinDestinationScreen route={sendBitcoinDestination} />
        </ContextForScreen>,
      );
      await triggerParseDestination();

      expect(parseDestinationMock).toHaveBeenCalledWith(
        expect.objectContaining({
          lnurlDomains: ['blink.sv', 'blink.sv', 'pay.blink.sv', 'pay.bbw.sv'],
        }),
      );
    });
  });

  /**
   * The screen runs the real resolver, so this pins the connected account reaching the
   * own-address check: without it the wallet's own address opens the amount step.
   */
  describe("the wallet's own on-chain address (self-custodial)", () => {
    const ownAddress = 'BC1POWN';

    beforeEach(() => {
      useActiveWalletMock.mockReturnValue({
        isSelfCustodial: true,
        isReady: true,
        needsBackendAuth: false,
        wallets: activeWalletWallets,
        status: 'ready',
        accountType: 'SelfCustodial',
      });
      useSelfCustodialWalletMock.mockReturnValue({
        sdk: { parse: jest.fn() },
        connectedAccountId: 'sc-account-1',
      } as never);
      useScanContextMock.mockReturnValue({
        myWalletIds: ['btc-wallet-id'],
        bitcoinNetwork: 'mainnet',
        lnurlDomains: [],
      });
      parseDestinationMock.mockResolvedValue({
        valid: true,
        destinationDirection: DestinationDirection.Send,
        validDestination: {
          valid: true,
          paymentType: PaymentType.Onchain,
          address: ownAddress,
        },
        createPaymentDetail: jest.fn(),
      } as ParseDestinationResult);
      mockIsIssuedOnchainAddressOf.mockImplementation(
        async (accountId: string, address: string) =>
          accountId === 'sc-account-1' && address === ownAddress,
      );
    });

    it('shows the on-chain self-payment error for an address the wallet handed out', async () => {
      jest.mocked(Clipboard.getString).mockResolvedValueOnce(ownAddress);
      await render(
        <ContextForScreen>
          <SendBitcoinDestinationScreen route={sendBitcoinDestination} />
        </ContextForScreen>,
      );
      const searchResponder = getResponderByLabel(LL.SendBitcoinScreen.placeholder());
      await fireEvent.press(within(searchResponder).getByText(LL.common.paste()));
      await flushAsync();
      await flushAsync();

      expect(mockIsIssuedOnchainAddressOf).toHaveBeenCalledWith('sc-account-1', ownAddress);
      expect(screen.getByText(LL.SendBitcoinDestinationScreen.ownOnchainAddress())).toBeTruthy();
      expect(screen.getByTestId(LL.common.next())).toBeDisabled();

      await fireEvent.press(screen.getByLabelText(LL.common.next()));
      await flushAsync();

      // Unlike the sender's own username, there is nothing to convert: no screen opens.
      expect(mockNavigate).not.toHaveBeenCalledWith('conversionDetails');
      expect(mockNavigate).not.toHaveBeenCalledWith('sendBitcoinDetails', expect.anything());
    });
  });
});

const waitMs = async (ms: number) => {
  await act(async () => {
    await new Promise<void>((resolve) => {
      setTimeout(resolve, ms);
    });
  });
};

const defaultActiveWallet = () => ({
  isSelfCustodial: false,
  isReady: true,
  needsBackendAuth: false,
  wallets: activeWalletWallets,
  status: 'ready',
  accountType: 'Custodial',
});

const makeContact = (id: string, handle: string, transactionsCount = 0) => ({
  id,
  handle,
  username: handle,
  alias: null,
  transactionsCount,
});

const intraledgerResult = (handle: string): ParseDestinationResult => ({
  valid: true,
  destinationDirection: DestinationDirection.Send,
  validDestination: {
    valid: true,
    paymentType: PaymentType.Intraledger,
    handle,
    walletId: 'wallet-id',
  },
  createPaymentDetail: jest.fn(),
});

const lnurlResult = (identifier: string): ParseDestinationResult => ({
  valid: true,
  destinationDirection: DestinationDirection.Send,
  validDestination: {
    valid: true,
    paymentType: PaymentType.Lnurl,
    lnurl: 'lnurl',
    isMerchant: false,
    lnurlParams: {
      callback: 'https://example.com/callback',
      fixed: true,
      min: 0 as Satoshis,
      max: 2000 as Satoshis,
      domain: 'example.com',
      metadata: [['text/plain', 'description']],
      metadataHash: 'hash',
      identifier,
      description: 'description',
      image: '',
      commentAllowed: 0,
      rawData: {},
    },
  },
  createPaymentDetail: jest.fn(),
});

const renderScreen = async (route: typeof sendBitcoinDestination = sendBitcoinDestination) =>
  render(
    <ContextForScreen>
      <SendBitcoinDestinationScreen route={route} />
    </ContextForScreen>,
  );

const withParams = (params: Record<string, string | boolean | undefined>) =>
  ({
    ...sendBitcoinDestination,
    params: { ...sendBitcoinDestination.params, ...params },
  }) as unknown as typeof sendBitcoinDestination;

// eslint-disable-next-line max-lines-per-function
describe('SendBitcoinDestinationScreen remaining behaviour', () => {
  let LL: ReturnType<typeof i18nObject>;
  const parseDestinationMock = parseDestination as jest.MockedFunction<typeof parseDestination>;
  const destinationQueryMock = useSendBitcoinDestinationQuery as jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
    loadLocale('en');
    LL = i18nObject('en');
    mockPhoneInfoOnce = false;
    mockDeviceCountryCode = 'SV';
    useActiveWalletMock.mockReturnValue(defaultActiveWallet());
    useSelfCustodialWalletMock.mockReturnValue({ sdk: undefined });
    useScanContextMock.mockReturnValue({
      myWalletIds: ['btc-wallet-id'],
      bitcoinNetwork: 'mainnet',
      lnurlDomains: ['blink.sv'],
    });
    mockedDestinationData = {
      globals: { network: 'mainnet' },
      me: {
        id: 'mocked-user-id',
        defaultAccount: { id: 'mocked-account-id', wallets: [{ id: 'btc-wallet-id' }] },
        contacts: [],
      },
    };
  });

  const searchInput = () => screen.getByLabelText(LL.SendBitcoinScreen.placeholder());
  const phoneInput = () => screen.getByLabelText(LL.common.phoneNumber());
  const pressNext = async () => fireEvent.press(screen.getByLabelText(LL.common.next()));
  const pickCountry = async (cca2: string) =>
    act(async () => mockCountryPicker.mock.lastCall?.[0].onSelect({ cca2 }));
  const pressSearchPaste = async () =>
    fireEvent.press(
      within(getResponderByLabel(LL.SendBitcoinScreen.placeholder())).getByText(LL.common.paste()),
    );
  const pressPhonePaste = async () =>
    fireEvent.press(
      within(getResponderByLabel(LL.common.phoneNumber())).getByText(LL.common.paste()),
    );

  describe('self-custodial wallet that is not ready', () => {
    it.each(['error', 'unavailable'])(
      'shows the wallet offline message when the status is %s',
      async (status) => {
        useActiveWalletMock.mockReturnValue({
          ...defaultActiveWallet(),
          isSelfCustodial: true,
          isReady: false,
          status,
        });

        await renderScreen();
        await flushEffects();

        expect(screen.getByText(LL.SendBitcoinScreen.walletOffline())).toBeTruthy();
        expect(screen.queryByLabelText(LL.SendBitcoinScreen.placeholder())).toBeNull();
        expect(activityIndicators()).toHaveLength(0);
      },
    );

    it('shows a spinner while the wallet is still loading', async () => {
      useActiveWalletMock.mockReturnValue({
        ...defaultActiveWallet(),
        isSelfCustodial: true,
        isReady: false,
        status: 'loading',
      });

      await renderScreen();
      await flushEffects();

      expect(screen.queryByText(LL.SendBitcoinScreen.walletOffline())).toBeNull();
      expect(activityIndicators()).toHaveLength(1);
    });
  });

  describe('contact list', () => {
    it('shows a spinner in the empty list while contacts are loading', async () => {
      destinationQueryMock.mockReturnValueOnce({ loading: true, data: undefined });
      destinationQueryMock.mockReturnValue({ loading: true, data: undefined });

      await renderScreen();
      await flushEffects();

      expect(activityIndicators().length).toBeGreaterThan(0);
      expect(screen.queryByText(LL.SendBitcoinScreen.orSaved())).toBeNull();

      destinationQueryMock.mockImplementation(() => ({
        loading: false,
        data: mockedDestinationData,
      }));
    });

    it('lists contacts by transaction count, most used first', async () => {
      mockedDestinationData.me.contacts = [
        makeContact('1', 'rarely', 1),
        makeContact('2', 'often', 9),
        makeContact('3', 'sometimes', 4),
      ];

      await renderScreen();
      await flushEffects();

      const shown = screen.getAllByText(/@blink\.sv$/).map((node) => node.props.children as string);
      expect(shown).toEqual(['often@blink.sv', 'sometimes@blink.sv', 'rarely@blink.sv']);
      expect(screen.getByText(LL.SendBitcoinScreen.orSaved())).toBeTruthy();
    });

    it('filters contacts by any typed word and skips contacts without a handle', async () => {
      mockedDestinationData.me.contacts = [
        makeContact('1', 'alice', 2),
        makeContact('2', 'bob', 1),
        makeContact('3', '', 0),
      ];

      await renderScreen();
      await flushEffects();

      await fireEvent.changeText(searchInput(), 'ALI  zed');
      await flushEffects();

      expect(screen.getByText('alice@blink.sv')).toBeTruthy();
      expect(screen.queryByText('bob@blink.sv')).toBeNull();

      await fireEvent.changeText(searchInput(), '');
      await flushEffects();

      expect(screen.getByText('bob@blink.sv')).toBeTruthy();
    });

    it.each([
      'bc1qxyz',
      'tb1qxyz',
      'lnurl1abc',
      'lightning:lnbc',
      'bitcoin:bc1',
      '1BoatSLRHtKNngkdXEeobR76b53LETtpyT',
      '3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy',
      'lnbc1invoice',
      'someone@domain.com',
      'plainname',
    ])('keeps the screen usable while typing %s', async (typed) => {
      await renderScreen();
      await flushEffects();

      await fireEvent.changeText(searchInput(), typed);
      await flushEffects();

      expect(searchInput().props.value).toBe(typed);
      expect(screen.getByLabelText(LL.common.next())).toBeTruthy();
    });

    it('does nothing when a contact is tapped while a destination is validating', async () => {
      mockedDestinationData.me.contacts = [makeContact('1', 'alice', 1)];
      parseDestinationMock.mockImplementation(() => new Promise(() => {}));

      await renderScreen();
      await flushEffects();

      await fireEvent.changeText(searchInput(), 'ali');
      await pressNext();
      await flushAsync();
      expect(parseDestinationMock).toHaveBeenCalledTimes(1);

      await fireEvent.press(screen.getByText('alice@blink.sv'));
      await flushAsync();

      expect(parseDestinationMock).toHaveBeenCalledTimes(1);
      expect(searchInput().props.value).toBe('ali');
    });

    it('validates a tapped username contact as a lightning address and navigates on', async () => {
      mockedDestinationData.me.contacts = [makeContact('1', 'alice', 1)];
      parseDestinationMock.mockResolvedValue(intraledgerResult('alice'));

      await renderScreen();
      await flushEffects();

      await fireEvent.press(screen.getByText('alice@blink.sv'));
      await flushAsync();
      await flushAsync();

      expect(parseDestinationMock).toHaveBeenCalledWith(
        expect.objectContaining({ rawInput: 'alice@blink.sv' }),
      );
      expect(mockNavigate).toHaveBeenCalledWith(
        'sendBitcoinDetails',
        expect.objectContaining({
          paymentDestination: expect.objectContaining({
            destinationDirection: DestinationDirection.Send,
          }),
        }),
      );
    });

    it('validates the same contact again when it is tapped a second time', async () => {
      mockedDestinationData.me.contacts = [makeContact('1', 'alice', 1)];
      parseDestinationMock.mockResolvedValue(intraledgerResult('alice'));

      await renderScreen();
      await flushEffects();

      await fireEvent.press(screen.getByText('alice@blink.sv'));
      await flushAsync();
      await flushAsync();
      await fireEvent.press(screen.getByText('alice@blink.sv'));
      await flushAsync();
      await flushAsync();

      expect(parseDestinationMock).toHaveBeenCalledTimes(2);
      expect(mockNavigate).toHaveBeenCalledTimes(2);
    });

    it('validates an empty destination when a contact without a handle is tapped', async () => {
      mockedDestinationData.me.contacts = [
        {
          id: '1',
          handle: null as unknown as string,
          username: null,
          alias: null,
          transactionsCount: 0,
        },
      ];
      parseDestinationMock.mockResolvedValue(intraledgerResult('nobody'));

      await renderScreen();
      await flushEffects();

      // The contact row's user icon; the press reaches the ListItem's handler.
      await fireEvent.press(screen.getAllByTestId('icon-user')[0]);
      await flushAsync();

      expect(parseDestinationMock).toHaveBeenCalledWith(expect.objectContaining({ rawInput: '' }));
    });

    it("uses the contact's lightning address in the phone flow when no country is known", async () => {
      mockDeviceCountryCode = undefined;
      mockedDestinationData.me.contacts = [
        makeContact('1', '+50370000000', 2),
        makeContact('2', 'alice', 1),
      ];
      await renderScreen();
      await flushAsync();

      await fireEvent(phoneInput(), 'focus');
      await flushAsync();
      // the phone input only lists phone-number contacts
      expect(screen.queryByText('alice@blink.sv')).toBeNull();

      await fireEvent.press(screen.getByText('+50370000000@blink.sv'));
      await flushAsync();
      await waitMs(150);

      // without a country the address cannot be read as a phone number, so the
      // phone flow rejects it before resolving anything
      expect(screen.getByText(LL.SendBitcoinDestinationScreen.invalidPhoneNumber())).toBeTruthy();
      expect(parseDestinationMock).not.toHaveBeenCalled();
      expect(phoneInput().props.value).toBe('+50370000000@blink.sv');
    });

    it('re-enables the country code after a tapped phone contact settles', async () => {
      mockedDestinationData.me.contacts = [makeContact('1', '+50370000000', 1)];
      parseDestinationMock.mockResolvedValue(lnurlResult('+50370000000'));

      await renderScreen();
      await flushAsync();

      await fireEvent.press(screen.getByText('+50370000000@blink.sv'));
      await flushAsync();
      await waitMs(150);

      expect(parseDestinationMock).toHaveBeenCalledWith(
        expect.objectContaining({ rawInput: '+50370000000' }),
      );
      expect(phoneInput().props.value).toBe('70000000');
      // known contact, so no confirmation is needed and the screen moves on
      expect(mockNavigate).toHaveBeenCalledWith('sendBitcoinDetails', expect.anything());
    });
  });

  describe('validation results', () => {
    it('does not start validating when the bitcoin network is unknown', async () => {
      useScanContextMock.mockReturnValue({
        myWalletIds: ['btc-wallet-id'],
        bitcoinNetwork: undefined as unknown as string,
        lnurlDomains: [],
      });

      await renderScreen();
      await flushEffects();

      await fireEvent.changeText(searchInput(), 'alice');
      await pressNext();
      await flushAsync();

      expect(parseDestinationMock).not.toHaveBeenCalled();
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('does not start validating when no wallets are known yet', async () => {
      destinationQueryMock.mockReturnValue({ loading: false, data: undefined });

      await renderScreen();
      await flushEffects();

      await fireEvent.changeText(searchInput(), 'alice');
      await pressNext();
      await flushAsync();

      expect(parseDestinationMock).not.toHaveBeenCalled();

      destinationQueryMock.mockImplementation(() => ({
        loading: false,
        data: mockedDestinationData,
      }));
    });

    it('navigates to conversion details for a payment to self', async () => {
      parseDestinationMock.mockResolvedValue({
        valid: false,
        invalidReason: InvalidDestinationReason.SelfPayment,
        invalidPaymentDestination: {
          valid: false,
          paymentType: PaymentType.Intraledger,
          invalidReason: InvalidIntraledgerReason.WrongDomain,
          handle: 'me',
        },
      } as ParseDestinationResult);

      await renderScreen();
      await flushEffects();

      await fireEvent.changeText(searchInput(), 'me');
      await pressNext();
      await flushAsync();

      expect(mockNavigate).toHaveBeenCalledWith('conversionDetails');
      expect(searchInput().props.value).toBe('me');
    });

    it('navigates to redeem details for an lnurl-withdraw destination', async () => {
      const receiveDestination = {
        valid: true,
        destinationDirection: DestinationDirection.Receive,
        validDestination: {
          paymentType: PaymentType.Lnurl,
          valid: true,
          lnurl: 'lnurlw',
          callback: 'https://example.com/withdraw',
          domain: 'example.com',
          k1: 'k1',
          defaultDescription: 'withdraw',
          minWithdrawable: 1000,
          maxWithdrawable: 5000,
        },
      } as ParseDestinationResult;
      parseDestinationMock.mockResolvedValue(receiveDestination);

      await renderScreen();
      await flushEffects();

      await fireEvent.changeText(searchInput(), 'lnurl1withdraw');
      await pressNext();
      await flushAsync();
      await flushAsync();

      expect(mockNavigate).toHaveBeenCalledWith('redeemBitcoinDetail', {
        receiveDestination,
      });
      expect(mockNavigate).not.toHaveBeenCalledWith('sendBitcoinDetails', expect.anything());
    });

    it('stays on the screen for a valid destination with no known direction', async () => {
      // not a shape parseDestination produces today; pins the effect's fall-through
      parseDestinationMock.mockResolvedValue({
        valid: true,
        validDestination: { valid: true, paymentType: PaymentType.Onchain },
      } as unknown as ParseDestinationResult);

      await renderScreen();
      await flushEffects();

      await fireEvent.changeText(searchInput(), 'odd');
      await pressNext();
      await flushAsync();
      await flushAsync();

      expect(parseDestinationMock).toHaveBeenCalledTimes(1);
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('skips the confirmation for a phone recipient already confirmed for the same number', async () => {
      parseDestinationMock.mockResolvedValue(lnurlResult('+50370000000'));

      await renderScreen();
      await flushAsync();

      await fireEvent.changeText(phoneInput(), '70000000');
      await flushAsync();
      await pressNext();
      await flushAsync();

      await fireEvent.press(
        screen.getByLabelText(
          LL.SendBitcoinDestinationScreen.confirmUsernameModal.checkBox({
            lnAddress: '+50370000000@blink.sv',
          }),
        ),
      );
      await fireEvent.press(
        screen.getByLabelText(LL.SendBitcoinDestinationScreen.confirmUsernameModal.confirmButton()),
      );
      await flushAsync();
      expect(mockNavigate).toHaveBeenCalledWith('sendBitcoinDetails', expect.anything());

      await pressNext();
      await flushAsync();

      expect(parseDestinationMock).toHaveBeenCalledTimes(2);
      expect(
        screen.queryByText(LL.SendBitcoinDestinationScreen.confirmUsernameModal.title()),
      ).toBeNull();
      expect(mockNavigate).toHaveBeenCalledTimes(2);
      await settleModalAnimations();
    });

    it('marks a valid destination without moving on when submitted from the keyboard', async () => {
      parseDestinationMock.mockResolvedValue(lnurlResult('someone@example.com'));

      await renderScreen();
      await flushEffects();

      await fireEvent.changeText(searchInput(), 'someone@example.com');
      await fireEvent(searchInput(), 'submitEditing');
      await flushAsync();
      await flushAsync();

      expect(parseDestinationMock).toHaveBeenCalledWith(
        expect.objectContaining({ rawInput: 'someone@example.com' }),
      );
      // submit only validates; only the next button navigates
      expect(mockNavigate).not.toHaveBeenCalled();
      expect(screen.getByLabelText(LL.common.next())).toBeTruthy();
    });

    it('does not validate on keyboard submit when the network is unknown', async () => {
      useScanContextMock.mockReturnValue({
        myWalletIds: [],
        bitcoinNetwork: undefined as unknown as string,
        lnurlDomains: [],
      });

      await renderScreen();
      await flushEffects();

      await fireEvent.changeText(searchInput(), 'alice');
      await fireEvent(searchInput(), 'submitEditing');
      await flushAsync();

      expect(parseDestinationMock).not.toHaveBeenCalled();
    });

    it('asks to confirm a new phone recipient whose lnurl identifier has no domain', async () => {
      parseDestinationMock.mockResolvedValue(lnurlResult('+50370000000'));

      await renderScreen();
      await flushAsync();

      await fireEvent.changeText(phoneInput(), '70000000');
      await flushAsync();
      await fireEvent(phoneInput(), 'submitEditing');
      await flushAsync();
      await flushAsync();

      expect(parseDestinationMock).toHaveBeenCalledWith(
        expect.objectContaining({ rawInput: '+50370000000' }),
      );
      expect(
        await screen.findByText(LL.SendBitcoinDestinationScreen.confirmUsernameModal.title()),
      ).toBeTruthy();
      await settleModalAnimations();
    });

    it('does not validate a phone keyboard submit when the network is unknown', async () => {
      useScanContextMock.mockReturnValue({
        myWalletIds: [],
        bitcoinNetwork: undefined as unknown as string,
        lnurlDomains: [],
      });

      await renderScreen();
      await flushAsync();

      await fireEvent.changeText(phoneInput(), '70000000');
      await flushAsync();
      await fireEvent(phoneInput(), 'submitEditing');
      await flushAsync();

      expect(parseDestinationMock).not.toHaveBeenCalled();
    });
  });

  describe('route params', () => {
    it('puts a scanned username into the search input without validating it', async () => {
      const { rerender } = await renderScreen();
      await flushAsync();

      await rerender(
        <ContextForScreen>
          <SendBitcoinDestinationScreen route={withParams({ username: 'alice' })} />
        </ContextForScreen>,
      );
      await flushAsync();

      expect(searchInput().props.value).toBe('alice');
      expect(parseDestinationMock).not.toHaveBeenCalled();
    });

    it('bounces a scanned phone-number username back into the search input', async () => {
      mockPhoneInfoOnce = true;
      const { rerender } = await renderScreen();
      await flushAsync();

      await rerender(
        <ContextForScreen>
          <SendBitcoinDestinationScreen route={withParams({ username: '+50370000000' })} />
        </ContextForScreen>,
      );
      await flushAsync();
      mockPhoneInfoOnce = false;

      // looks off: the number is first routed to the phone input, but switching
      // focus clears the phone info, so the effect re-runs and lands it in search
      expect(searchInput().props.value).toBe('+50370000000');
      expect(phoneInput().props.value).toBe('');
      expect(parseDestinationMock).not.toHaveBeenCalled();
    });

    it('opens the scanner when the scan button was pressed', async () => {
      await renderScreen(withParams({ scanPressed: true as unknown as string }));
      await flushEffects();

      expect(mockSetParams).toHaveBeenCalledWith({ scanPressed: undefined });
      expect(mockNavigate).toHaveBeenCalledWith('scanningQRCode');
      expect(searchInput().props.value).toBe('');
    });
  });

  describe('paste buttons', () => {
    it('reports and toasts when the clipboard cannot be read into the search input', async () => {
      const failure = new Error('clipboard denied');
      jest.mocked(Clipboard.getString).mockRejectedValueOnce(failure);

      await renderScreen();
      await flushEffects();

      await pressSearchPaste();
      await flushAsync();

      expect(reportError).toHaveBeenCalledWith('send-bitcoin-destination', failure);
      expect(toastShow).toHaveBeenCalledWith(expect.objectContaining({ type: 'error' }));
      const { message } = jest.mocked(toastShow).mock.calls[0][0] as {
        message: (ll: typeof LL) => string;
      };
      expect(message(LL)).toBe(LL.SendBitcoinDestinationScreen.clipboardError());
      expect(parseDestinationMock).not.toHaveBeenCalled();
    });

    it('reports and toasts when the clipboard cannot be read into the phone input', async () => {
      const failure = new Error('clipboard denied');
      jest.mocked(Clipboard.getString).mockRejectedValueOnce(failure);

      await renderScreen();
      await flushAsync();

      await pressPhonePaste();
      await flushAsync();

      expect(reportError).toHaveBeenCalledWith('send-bitcoin-destination', failure);
      const { message } = jest.mocked(toastShow).mock.calls[0][0] as {
        message: (ll: typeof LL) => string;
      };
      expect(message(LL)).toBe(LL.SendBitcoinDestinationScreen.clipboardError());
    });

    it('pastes a non-phone clipboard into the phone input as-is when validation cannot start', async () => {
      useScanContextMock.mockReturnValue({
        myWalletIds: [],
        bitcoinNetwork: undefined as unknown as string,
        lnurlDomains: [],
      });
      jest.mocked(Clipboard.getString).mockResolvedValueOnce('12');

      await renderScreen();
      await flushAsync();

      await pressPhonePaste();
      await flushAsync();
      await waitMs(150);

      expect(parseDestinationMock).not.toHaveBeenCalled();
      // the raw phone number is never set because validation did not start
      expect(phoneInput().props.value).toBe('');
    });

    it('validates a pasted phone number and re-enables the country code afterwards', async () => {
      jest.mocked(Clipboard.getString).mockResolvedValueOnce('+503 7000 0000');
      parseDestinationMock.mockResolvedValue(lnurlResult('+50370000000'));

      await renderScreen();
      await flushAsync();

      await pressPhonePaste();
      await flushAsync();
      await waitMs(150);

      expect(parseDestinationMock).toHaveBeenCalledWith(
        expect.objectContaining({ rawInput: '+50370000000' }),
      );
      expect(phoneInput().props.value).toBe('70000000');
      await settleModalAnimations();
    });

    it('ignores the search paste button while a phone destination is validating', async () => {
      parseDestinationMock.mockImplementation(() => new Promise(() => {}));

      await renderScreen();
      await flushAsync();

      await fireEvent.changeText(phoneInput(), '70000000');
      await flushAsync();
      await pressNext();
      await flushAsync();
      expect(parseDestinationMock).toHaveBeenCalledTimes(1);

      await pressSearchPaste();
      await flushAsync();

      expect(Clipboard.getString).not.toHaveBeenCalled();
      expect(phoneInput().props.value).toBe('70000000');
    });

    it('ignores the phone paste button while a search destination is validating', async () => {
      parseDestinationMock.mockImplementation(() => new Promise(() => {}));

      await renderScreen();
      await flushAsync();

      await fireEvent.changeText(searchInput(), 'alice');
      await pressNext();
      await flushAsync();
      expect(parseDestinationMock).toHaveBeenCalledTimes(1);

      await pressPhonePaste();
      await flushAsync();

      expect(Clipboard.getString).not.toHaveBeenCalled();
      expect(searchInput().props.value).toBe('alice');
    });

    it('pastes into the search input without validating when the network is unknown', async () => {
      useScanContextMock.mockReturnValue({
        myWalletIds: [],
        bitcoinNetwork: undefined as unknown as string,
        lnurlDomains: [],
      });
      jest.mocked(Clipboard.getString).mockResolvedValueOnce('alice');

      await renderScreen();
      await flushEffects();

      await pressSearchPaste();
      await flushAsync();

      expect(searchInput().props.value).toBe('alice');
      expect(parseDestinationMock).not.toHaveBeenCalled();
    });

    it('rejects a phone paste as a search entry when focus moved to search meanwhile', async () => {
      let resolveClipboard: (value: string) => void = () => {};
      jest.mocked(Clipboard.getString).mockImplementationOnce(
        () =>
          new Promise<string>((resolve) => {
            resolveClipboard = resolve;
          }),
      );
      await renderScreen();
      await flushAsync();

      // Not awaited: the press resolves only once the pending clipboard read has.
      const paste = pressPhonePaste();
      await waitFor(() => expect(Clipboard.getString).toHaveBeenCalledTimes(1));
      await flushAsync();
      await fireEvent(searchInput(), 'focus');
      await flushAsync();

      await act(async () => {
        resolveClipboard('+50370000000');
        await paste;
      });
      await waitMs(150);

      // the search input stays active, so the pasted number is validated as a
      // search entry, where phone numbers are not allowed
      expect(screen.getByText(LL.SendBitcoinDestinationScreen.phoneNotAllowed())).toBeTruthy();
      expect(parseDestinationMock).not.toHaveBeenCalled();
      expect(phoneInput().props.value).toBe('');
    });

    it('clears the search input with its close icon', async () => {
      await renderScreen();
      await flushEffects();

      await fireEvent.changeText(searchInput(), 'alice');
      await flushEffects();
      expect(
        within(getResponderByLabel(LL.SendBitcoinScreen.placeholder())).queryByText(
          LL.common.paste(),
        ),
      ).toBeNull();

      const closeButton = within(
        getResponderByLabel(LL.SendBitcoinScreen.placeholder()),
      ).getAllByTestId('icon-close')[0];
      await fireEvent.press(closeButton);
      await flushEffects();

      expect(searchInput().props.value).toBe('');
    });
  });

  describe('clearing the input while a username is still being checked', () => {
    const unresolved = (invalidReason: InvalidDestinationReason, input: string) =>
      ({
        valid: false,
        invalidReason,
        invalidPaymentDestination: {
          valid: true,
          paymentType: PaymentType.Intraledger,
          handle: input,
        },
      }) as ParseDestinationResult;

    afterEach(() => {
      jest
        .mocked(useUsernameAvailableLazyQuery)
        .mockImplementation(
          () => [jest.fn()] as never as ReturnType<typeof useUsernameAvailableLazyQuery>,
        );
    });

    it.each<[string, (check: PromiseWithResolvers<unknown>) => void]>([
      ['answers', (check) => check.resolve({ data: { usernameAvailable: false } })],
      ['fails', (check) => check.reject(new Error('Username lookup timed out'))],
    ])('leaves the empty field usable when the check %s late', async (_, settleCheck) => {
      const check = Promise.withResolvers<unknown>();
      const usernameAvailable = jest.fn(() => check.promise);
      jest
        .mocked(useUsernameAvailableLazyQuery)
        .mockReturnValue([usernameAvailable] as never as ReturnType<
          typeof useUsernameAvailableLazyQuery
        >);
      // the backend knows no custodial account, and then the address server does not answer
      parseDestinationMock.mockImplementation(async ({ rawInput, preferLnurlForInternalHandles }) =>
        unresolved(
          preferLnurlForInternalHandles
            ? InvalidDestinationReason.LnurlServiceError
            : InvalidDestinationReason.UsernameDoesNotExist,
          rawInput,
        ),
      );
      await renderScreen();
      await flushEffects();
      await fireEvent.changeText(searchInput(), 'maria');
      await pressNext();
      await flushAsync();
      expect(usernameAvailable).toHaveBeenCalledTimes(1);

      await fireEvent.press(screen.getByLabelText(LL.Accessibility.clear()));
      settleCheck(check);
      await flushAsync();

      expect(searchInput().props.value).toBe('');
      await fireEvent.changeText(searchInput(), 'jose');
      expect(searchInput().props.value).toBe('jose');
    });

    it('stays on the screen when the answer that the name is my own comes late', async () => {
      const lookup = Promise.withResolvers<ParseDestinationResult>();
      parseDestinationMock.mockReturnValue(lookup.promise);
      await renderScreen();
      await flushEffects();
      await fireEvent.changeText(searchInput(), 'me');
      await pressNext();
      await flushAsync();

      await fireEvent.press(screen.getByLabelText(LL.Accessibility.clear()));
      lookup.resolve(unresolved(InvalidDestinationReason.SelfPayment, 'me'));
      await flushAsync();

      expect(searchInput().props.value).toBe('');
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('does not go on with the old phone number when it is edited during the check', async () => {
      const lookup = Promise.withResolvers<ParseDestinationResult>();
      parseDestinationMock.mockReturnValue(lookup.promise);
      await renderScreen();
      await flushAsync();
      await fireEvent.changeText(phoneInput(), '70000000');
      await flushAsync();
      await pressNext();
      await flushAsync();

      await fireEvent.changeText(phoneInput(), '71111111');
      await flushAsync();
      lookup.resolve(unresolved(InvalidDestinationReason.SelfPayment, '+50370000000'));
      await flushAsync();
      expect(mockNavigate).not.toHaveBeenCalled();

      await pressNext();
      await flushAsync();
      expect(parseDestinationMock).toHaveBeenLastCalledWith(
        expect.objectContaining({ rawInput: '+50371111111' }),
      );
    });

    it('checks the new number when only the country is changed during the check', async () => {
      const lookup = Promise.withResolvers<ParseDestinationResult>();
      parseDestinationMock.mockReturnValue(lookup.promise);
      await renderScreen();
      await flushAsync();
      await fireEvent.changeText(phoneInput(), '70000000');
      await flushAsync();
      await pressNext();
      await flushAsync();
      expect(parseDestinationMock).toHaveBeenLastCalledWith(
        expect.objectContaining({ rawInput: '+50370000000' }),
      );

      await pickCountry('CR');
      await flushAsync();
      lookup.resolve(unresolved(InvalidDestinationReason.SelfPayment, '+50370000000'));
      await flushAsync();
      expect(mockNavigate).not.toHaveBeenCalled();
      expect(phoneInput().props.value).toBe('70000000');

      await pressNext();
      await flushAsync();
      expect(parseDestinationMock).toHaveBeenCalledTimes(2);
      expect(parseDestinationMock).toHaveBeenLastCalledWith(
        expect.objectContaining({ rawInput: '+50670000000' }),
      );
    });

    it.each<[string, () => Promise<unknown>]>([
      ['the same country is picked', () => pickCountry('US')],
      ['the country picked has the same calling code', () => pickCountry('CA')],
      [
        'the edit leaves the same digits',
        async () => fireEvent.changeText(phoneInput(), '415-5552671'),
      ],
    ])('keeps the check when %s', async (_, change) => {
      mockDeviceCountryCode = 'US';
      const lookup = Promise.withResolvers<ParseDestinationResult>();
      parseDestinationMock.mockReturnValue(lookup.promise);
      await renderScreen();
      await flushAsync();
      await fireEvent.changeText(phoneInput(), '4155552671');
      await flushAsync();
      await pressNext();
      await flushAsync();

      await change();
      await flushAsync();
      lookup.resolve(unresolved(InvalidDestinationReason.SelfPayment, '+14155552671'));
      await flushAsync();

      expect(mockNavigate).toHaveBeenCalledWith('conversionDetails');
    });

    it('checks the number typed after a paste that could not be checked yet', async () => {
      const scanContext = useScanContextMock();
      useScanContextMock.mockReturnValue({
        ...scanContext,
        bitcoinNetwork: undefined as unknown as string,
      });
      jest.mocked(Clipboard.getString).mockResolvedValueOnce('+50370000000');
      await renderScreen();
      await flushAsync();
      await pressPhonePaste();
      await waitMs(150);
      expect(parseDestinationMock).not.toHaveBeenCalled();

      useScanContextMock.mockReturnValue(scanContext);
      parseDestinationMock.mockReturnValue(new Promise(() => {}));
      await fireEvent.changeText(phoneInput(), '71111111');
      await flushAsync();
      await pressNext();
      await flushAsync();

      expect(parseDestinationMock).toHaveBeenCalledTimes(1);
      expect(parseDestinationMock).toHaveBeenCalledWith(
        expect.objectContaining({ rawInput: '+50371111111' }),
      );
    });

    it('takes the answer of the last check when the same name is entered again', async () => {
      const lookups = [
        Promise.withResolvers<ParseDestinationResult>(),
        Promise.withResolvers<ParseDestinationResult>(),
      ];
      parseDestinationMock
        .mockReturnValueOnce(lookups[0].promise)
        .mockReturnValueOnce(lookups[1].promise);
      await renderScreen();
      await flushEffects();
      await fireEvent.changeText(searchInput(), 'me');
      await pressNext();
      await flushAsync();
      await fireEvent.press(screen.getByLabelText(LL.Accessibility.clear()));
      await fireEvent.changeText(searchInput(), 'me');
      await pressNext();
      await flushAsync();

      lookups[0].resolve(unresolved(InvalidDestinationReason.DestinationUnverifiable, 'me'));
      await flushAsync();
      expect(screen.queryByText(/We couldn't check/)).toBeNull();
      lookups[1].resolve(unresolved(InvalidDestinationReason.SelfPayment, 'me'));
      await flushAsync();

      expect(mockNavigate).toHaveBeenCalledWith('conversionDetails');
    });
  });

  describe('switching between inputs', () => {
    it('clears the phone number when the search input gains focus', async () => {
      await renderScreen();
      await flushAsync();

      await fireEvent.changeText(phoneInput(), '70000000');
      await flushAsync();
      expect(phoneInput().props.value).toBe('70000000');

      await fireEvent(searchInput(), 'focus');
      await flushAsync();

      expect(phoneInput().props.value).toBe('');
    });

    it('clears the search text when the phone input gains focus', async () => {
      await renderScreen();
      await flushAsync();

      await fireEvent.changeText(searchInput(), 'alice');
      await flushAsync();

      await fireEvent(phoneInput(), 'focus');
      await flushAsync();

      expect(searchInput().props.value).toBe('');
    });

    it('lets only the inactive input claim touches to take focus', async () => {
      await renderScreen();
      await flushAsync();

      const searchResponder = getResponderByLabel(LL.SendBitcoinScreen.placeholder());
      const phoneResponder = getResponderByLabel(LL.common.phoneNumber());
      expect(searchResponder.props.onStartShouldSetResponder()).toBe(false);
      expect(phoneResponder.props.onStartShouldSetResponder()).toBe(true);

      await fireEvent.changeText(phoneInput(), '70000000');
      await flushAsync();

      expect(
        getResponderByLabel(LL.SendBitcoinScreen.placeholder()).props.onStartShouldSetResponder(),
      ).toBe(true);
      expect(getResponderByLabel(LL.common.phoneNumber()).props.onStartShouldSetResponder()).toBe(
        false,
      );
    });
  });
});
