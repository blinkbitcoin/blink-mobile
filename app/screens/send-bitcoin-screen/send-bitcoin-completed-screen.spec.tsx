import { MockedProvider } from '@apollo/client/testing/react';
import { createCache } from '@app/graphql/cache';
import { IsAuthedContextProvider } from '@app/graphql/is-authed-context';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import { dark, light } from '@app/rne-theme/colors';
import { fonts } from '@app/rne-theme/fonts';
import SendBitcoinCompletedScreen from '@app/screens/send-bitcoin-screen/send-bitcoin-completed-screen';
import type { RouteProp } from '@react-navigation/native';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import type React from 'react';
import { type AppStateStatus, Linking, StyleSheet, View, type ViewStyle } from 'react-native';
import { surfaceColor } from '../../../__tests__/helpers/surface-color';
import { ContextForScreen, ContextForScreenWithTheme } from '../../../__tests__/screens/helper';
import mocks from '../../../__tests__/support/graphql-mocks';

const screenshotState = { isTakingScreenshot: false };
const mockCaptureAndShare = jest.fn();

jest.mock('@app/hooks', () => ({
  ...jest.requireActual('@app/hooks'),
  useScreenshot: () => ({
    isTakingScreenshot: screenshotState.isTakingScreenshot,
    captureAndShare: mockCaptureAndShare,
  }),
}));

jest.mock('react-native-view-shot', () => {
  return {
    __esModule: true,
    default: ({ children, style }: { children: React.ReactNode; style?: ViewStyle }) => (
      <View style={style} testID="view-shot">
        {children}
      </View>
    ),
  };
});

const mockNavigate = jest.fn();
const mockPopToTop = jest.fn();
const mockIsFocused = jest.fn(() => true);
const mockFocusListeners: (() => void)[] = [];
const mockNavigation = {
  navigate: mockNavigate,
  popToTop: mockPopToTop,
  isFocused: mockIsFocused,
  addListener: (event: string, handler: () => void) => {
    if (event !== 'focus') {
      throw new Error(`Trying to subscribe to unknown navigation event: ${event}`);
    }
    mockFocusListeners.push(handler);
    return () => {
      const index = mockFocusListeners.indexOf(handler);
      if (index !== -1) {
        mockFocusListeners.splice(index, 1);
      }
    };
  },
};
jest.mock('@react-navigation/native', () => {
  const actual = jest.requireActual('@react-navigation/native');
  return {
    ...actual,
    useNavigation: () => mockNavigation,
  };
});

let mockAppStateCurrentState: AppStateStatus = 'active';
const mockAppStateListeners: ((state: AppStateStatus) => void)[] = [];
jest.mock('react-native/Libraries/AppState/AppState', () => ({
  __esModule: true,
  default: {
    get currentState() {
      return mockAppStateCurrentState;
    },
    addEventListener: (event: string, handler: (state: AppStateStatus) => void) => {
      if (event !== 'change') {
        throw new Error(`Trying to subscribe to unknown event: ${event}`);
      }
      mockAppStateListeners.push(handler);
      return {
        remove: () => {
          const index = mockAppStateListeners.indexOf(handler);
          if (index !== -1) {
            mockAppStateListeners.splice(index, 1);
          }
        },
      };
    },
  },
}));

jest.useFakeTimers();

const MockedScreen = ({
  route,
}: {
  route: RouteProp<RootStackParamList, 'sendBitcoinCompleted'>;
}) => (
  <MockedProvider mocks={mocks} cache={createCache()}>
    <IsAuthedContextProvider value={true}>
      <SendBitcoinCompletedScreen route={route} />
    </IsAuthedContextProvider>
  </MockedProvider>
);

const successRoute = {
  key: 'sendBitcoinCompleted',
  name: 'sendBitcoinCompleted',
  params: {
    status: 'SUCCESS',
    arrivalAtMempoolEstimate: undefined,
  },
} as const;

const Success = () => <MockedScreen route={successRoute} />;

const queuedRoute = {
  key: 'sendBitcoinCompleted',
  name: 'sendBitcoinCompleted',
  params: {
    status: 'PENDING',
    arrivalAtMempoolEstimate: 10000,
  },
} as const;

const Queued = () => <MockedScreen route={queuedRoute} />;

const pendingRoute = {
  key: 'sendBitcoinCompleted',
  name: 'sendBitcoinCompleted',
  params: {
    status: 'PENDING',
    arrivalAtMempoolEstimate: undefined,
  },
} as const;

const Pending = () => <MockedScreen route={pendingRoute} />;

const SuccessAction = ({
  route,
}: {
  route: RouteProp<RootStackParamList, 'sendBitcoinCompleted'>;
}) => <MockedScreen route={route} />;

const timedRoute = {
  key: 'sendBitcoinCompleted',
  name: 'sendBitcoinCompleted',
  params: {
    status: 'SUCCESS',
    currencyAmount: '$0.03',
    satAmount: '25 SAT',
    currencyFeeAmount: '$0.00',
    satFeeAmount: '0 SAT',
    destination: 'alice',
    paymentType: 'lightning',
    createdAt: 1747691078,
  },
} as const;

const STALE_TRIP_MS = 31_000;
const QUICK_TRIP_MS = 5_000;

const triggerAppStateChange = async (nextState: AppStateStatus) => {
  expect(mockAppStateListeners).toHaveLength(1);
  await act(() => {
    mockAppStateListeners[0](nextState);
  });
};

const triggerFocus = async () => {
  expect(mockFocusListeners).toHaveLength(1);
  await act(() => {
    mockFocusListeners[0]();
  });
};

const advanceTime = async (ms: number) => {
  await act(() => {
    jest.advanceTimersByTime(ms);
  });
};

/** Moves the clock the hook reads without firing the success-icon timer, so a trip can be
 *  taken from the icon phase rather than the receipt. */
const travelWithoutTimers = (ms: number) => {
  jest.setSystemTime(Date.now() + ms);
};

const renderSuccess = async () => {
  await render(
    <ContextForScreen>
      <Success />
    </ContextForScreen>,
  );
  screen.getByTestId('Success Text');
};

describe('SendBitcoinCompletedScreen actions', () => {
  let LL: ReturnType<typeof i18nObject>;
  const receiptRoute = {
    key: 'sendBitcoinCompleted',
    name: 'sendBitcoinCompleted',
    params: {
      status: 'SUCCESS',
      currencyAmount: '$0.03',
      satAmount: '25 SAT',
      currencyFeeAmount: '$0.00',
      satFeeAmount: '0 SAT',
      destination: 'alice',
      paymentType: 'intraledger',
      createdAt: 1747691078,
    },
  } as const;

  const renderReceipt = async () => {
    await render(
      <ContextForScreen>
        <MockedScreen route={receiptRoute} />
      </ContextForScreen>,
    );
    await act(() => {
      jest.advanceTimersByTime(2300);
    });
  };

  beforeEach(() => {
    jest.clearAllMocks();
    loadLocale('en');
    LL = i18nObject('en');
    screenshotState.isTakingScreenshot = false;
  });

  it('puts Close under Share', async () => {
    await renderReceipt();

    const labels = screen
      .getAllByText(new RegExp(`^(${LL.common.share()}|${LL.common.close()})$`))
      .map((node) => node.props.children);

    expect(labels).toEqual([LL.common.share(), LL.common.close()]);
  });

  it('goes home from the Close button', async () => {
    await renderReceipt();

    await fireEvent.press(screen.getByText(LL.common.close()));

    expect(mockPopToTop).toHaveBeenCalledTimes(1);
  });

  it('keeps Close out of the shared receipt image', async () => {
    screenshotState.isTakingScreenshot = true;
    await renderReceipt();

    expect(screen.getByText('$0.03')).toBeTruthy();
    expect(screen.queryByText(LL.common.close())).toBeNull();
  });

  it('bolds the row values and leaves the labels regular', async () => {
    await renderReceipt();

    const fontOf = (text: string) =>
      StyleSheet.flatten(screen.getByText(text).props.style).fontFamily;

    expect(fontOf('$0.03')).toBe(fonts.bold);
    expect(fontOf('(25 SAT)')).toBe(fonts.bold);
    expect(fontOf(LL.SendBitcoinScreen.amount())).toBe(fonts.regular);
  });
});

describe('SendBitcoinCompletedScreen recipient', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    loadLocale('en');
    screenshotState.isTakingScreenshot = false;
  });

  const renderRecipient = async (paymentType: 'onchain' | 'lnurl', destination: string) => {
    const route = {
      key: 'sendBitcoinCompleted',
      name: 'sendBitcoinCompleted',
      params: {
        status: 'SUCCESS',
        currencyAmount: '$100.00',
        satAmount: '100,100 SAT',
        destination,
        paymentType,
        createdAt: 1747691078,
      },
    } as const;

    await render(
      <ContextForScreen>
        <SuccessAction route={route} />
      </ContextForScreen>,
    );

    await act(() => {
      jest.advanceTimersByTime(2300);
    });
  };

  it('prints an on-chain recipient in full and lets it wrap', async () => {
    const taprootAddress = 'bc1p5d7rjq7g6rdk2yhzks9smlaqtedr4dekq08ge8ztwac72sfr9rusxg3297';
    await renderRecipient('onchain', taprootAddress);

    const recipient = screen.getByText(taprootAddress);
    expect(recipient.props.numberOfLines).toBeUndefined();
    expect(recipient.props.ellipsizeMode).toBeUndefined();
  });

  it('shortens a bech32 LNURL recipient in the middle', async () => {
    const lnurl =
      'LNURL1DP68GURN8GHJ7CN5VDCXZ7FWV4UXZMTSD3JJUCM0D5H5Y4ZR9A25JNZW24FYCTMSV9UJ76F0XAYXKVJ3D5U4SCF52F6YCAELVD6HYUN9DE3HJ0242DZZVCTDDA6KUAPAX5S4RG46';
    await renderRecipient('lnurl', lnurl);

    expect(screen.queryByText(lnurl)).toBeNull();
    expect(screen.getByText(`${lnurl.slice(0, 13)}...${lnurl.slice(-8)}`)).toBeTruthy();
  });
});

describe('SendBitcoinCompletedScreen', () => {
  let LL: ReturnType<typeof i18nObject>;

  beforeEach(() => {
    jest.clearAllMocks();
    mockIsFocused.mockReturnValue(true);
    loadLocale('en');
    LL = i18nObject('en');
    screenshotState.isTakingScreenshot = false;
  });

  afterEach(() => {
    jest.clearAllTimers();
  });

  it('renders the Success state correctly', async () => {
    await render(
      <ContextForScreen>
        <Success />
      </ContextForScreen>,
    );

    const successTextElement = await waitFor(async () => screen.findByTestId('Success Text'));
    expect(within(successTextElement).getByTestId('SUCCESS')).toBeTruthy();
  });

  it('renders the Queued state correctly', async () => {
    await render(
      <ContextForScreen>
        <Queued />
      </ContextForScreen>,
    );

    const queuedTextElement = await waitFor(async () => screen.findByTestId('Success Text'));
    expect(within(queuedTextElement).getByTestId('QUEUED')).toBeTruthy();
  });

  it('renders the Pending state correctly', async () => {
    await render(
      <ContextForScreen>
        <Pending />
      </ContextForScreen>,
    );

    const pendingTextElement = await waitFor(async () => screen.findByTestId('Success Text'));
    expect(within(pendingTextElement).getByTestId('PENDING')).toBeTruthy();
  });

  it('tints the Pending icon with the warning token', async () => {
    await render(
      <ContextForScreen>
        <Pending />
      </ContextForScreen>,
    );

    const icon = await screen.findByTestId('icon-warning');
    expect(icon.props.color).toBe(light.warning);
    expect(icon.props.color).not.toBe(light.staticBrandOrange);
  });

  it('render successAction - LUD 09 - message', async () => {
    const lud09MessageRoute = {
      key: 'sendBitcoinCompleted',
      name: 'sendBitcoinCompleted',
      params: {
        status: 'SUCCESS',
        successAction: {
          tag: 'message',
          description: '',
          url: null,
          message: 'Thanks for your support.',
          ciphertext: null,
          iv: null,
          decipher: () => null,
        },
        currencyAmount: '$0.03',
        satAmount: '25 SAT',
        currencyFeeAmount: '$0.00',
        satFeeAmount: '0 SAT',
        destination: 'moises',
        paymentType: 'lightning',
        createdAt: 1747691078,
      },
    } as const;

    await render(
      <ContextForScreen>
        <SuccessAction route={lud09MessageRoute} />
      </ContextForScreen>,
    );

    await act(() => {
      jest.advanceTimersByTime(2300);
    });

    expect(screen.getByText(lud09MessageRoute.params.successAction.message)).toBeTruthy();
    expect(screen.getByText(lud09MessageRoute.params.currencyAmount)).toBeTruthy();
    expect(screen.getByText(lud09MessageRoute.params.currencyFeeAmount)).toBeTruthy();
    expect(screen.getByText(lud09MessageRoute.params.paymentType)).toBeTruthy();
    expect(screen.getByText(lud09MessageRoute.params.destination)).toBeTruthy();
    expect(screen.getByText(LL.common.share())).toBeTruthy();
  });

  it('render successAction - LUD 09 - URL', async () => {
    const lud09URLRoute = {
      key: 'sendBitcoinCompleted',
      name: 'sendBitcoinCompleted',
      params: {
        status: 'SUCCESS',
        successAction: {
          tag: 'url',
          description: null,
          url: 'https://es.blink.sv',
          message: null,
          ciphertext: null,
          iv: null,
          decipher: () => null,
        },
        currencyAmount: '$0.03',
        satAmount: '25 SAT',
        currencyFeeAmount: '$0.00',
        satFeeAmount: '0 SAT',
        destination: 'moises',
        paymentType: 'lightning',
        createdAt: 1747691078,
      },
    } as const;

    await render(
      <ContextForScreen>
        <SuccessAction route={lud09URLRoute} />
      </ContextForScreen>,
    );

    await act(() => {
      jest.advanceTimersByTime(2300);
    });

    const button = await waitFor(async () =>
      screen.findByTestId(LL.ScanningQRCodeScreen.openLinkTitle()),
    );
    expect(button).toBeTruthy();
    await fireEvent.press(button);
    expect(Linking.openURL).toHaveBeenCalledWith(lud09URLRoute.params.successAction.url);

    expect(screen.getByText(lud09URLRoute.params.successAction.url)).toBeTruthy();
    expect(screen.getByText(lud09URLRoute.params.currencyAmount)).toBeTruthy();
    expect(screen.getByText(lud09URLRoute.params.currencyFeeAmount)).toBeTruthy();
    expect(screen.getByText(lud09URLRoute.params.paymentType)).toBeTruthy();
    expect(screen.getByText(lud09URLRoute.params.destination)).toBeTruthy();
    expect(screen.getByText(LL.common.share())).toBeTruthy();
  });

  it('render successAction - LUD 09 - URL with description', async () => {
    const lud09URLWithDescRoute = {
      key: 'sendBitcoinCompleted',
      name: 'sendBitcoinCompleted',
      params: {
        status: 'SUCCESS',
        successAction: {
          tag: 'url',
          description: 'Example URL + description',
          url: 'https://es.blink.sv',
          message: null,
          ciphertext: null,
          iv: null,
          decipher: () => null,
        },
        currencyAmount: '$0.03',
        satAmount: '25 SAT',
        currencyFeeAmount: '$0.00',
        satFeeAmount: '0 SAT',
        destination: 'moises',
        paymentType: 'lightning',
        createdAt: 1747691078,
      },
    } as const;

    await render(
      <ContextForScreen>
        <SuccessAction route={lud09URLWithDescRoute} />
      </ContextForScreen>,
    );
    await act(() => {
      jest.advanceTimersByTime(2300);
    });
    const button = await waitFor(async () =>
      screen.findByTestId(LL.ScanningQRCodeScreen.openLinkTitle()),
    );
    expect(button).toBeTruthy();
    await fireEvent.press(button);
    expect(Linking.openURL).toHaveBeenCalledWith(lud09URLWithDescRoute.params.successAction.url);

    expect(
      screen.getByText(lud09URLWithDescRoute.params.successAction.description, {
        exact: false,
      }),
    ).toBeTruthy();
    expect(screen.getByText(lud09URLWithDescRoute.params.successAction.url)).toBeTruthy();
    expect(screen.getByText(lud09URLWithDescRoute.params.currencyAmount)).toBeTruthy();
    expect(screen.getByText(lud09URLWithDescRoute.params.currencyFeeAmount)).toBeTruthy();
    expect(screen.getByText(lud09URLWithDescRoute.params.paymentType)).toBeTruthy();
    expect(screen.getByText(lud09URLWithDescRoute.params.destination)).toBeTruthy();
    expect(screen.getByText(LL.common.share())).toBeTruthy();
  });

  it('render successAction - LUD 10 - message', async () => {
    const encryptedMessage = '131313';
    const lud10AESRoute = {
      key: 'sendBitcoinCompleted',
      name: 'sendBitcoinCompleted',
      params: {
        status: 'SUCCESS',
        successAction: {
          tag: 'aes',
          description: 'Here is your redeem code',
          url: null,
          message: null,
          ciphertext: '564u3BEMRefWUV1098gJ5w==',
          iv: 'IhkC5ktKB9LG91FvlbN2kg==',
          decipher: () => null,
        },
        preimage: '25004cd52960a3bac983e3f95c432341a7052cef37b9253b0b0b1256d754559b',
        currencyAmount: '$0.03',
        satAmount: '25 SAT',
        currencyFeeAmount: '$0.00',
        satFeeAmount: '0 SAT',
        destination: 'moises',
        paymentType: 'lightning',
        createdAt: 1747691078,
      },
    } as const;

    await render(
      <ContextForScreen>
        <SuccessAction route={lud10AESRoute} />
      </ContextForScreen>,
    );
    await act(() => {
      jest.advanceTimersByTime(2300);
    });

    expect(
      screen.getByText(`${lud10AESRoute.params.successAction.description} ${encryptedMessage}`),
    ).toBeTruthy();
    expect(screen.getByText(lud10AESRoute.params.currencyAmount)).toBeTruthy();
    expect(screen.getByText(lud10AESRoute.params.currencyFeeAmount)).toBeTruthy();
    expect(screen.getByText(lud10AESRoute.params.paymentType)).toBeTruthy();
    expect(screen.getByText(lud10AESRoute.params.destination)).toBeTruthy();
    expect(screen.getByText(LL.common.share())).toBeTruthy();
  });

  it('renders self-custodial AES plaintext from `message` (no ciphertext/iv)', async () => {
    const plaintext = 'redeem-code-XYZ';
    const description = 'Here is your AES secret';
    const selfCustodialAesRoute = {
      key: 'sendBitcoinCompleted',
      name: 'sendBitcoinCompleted',
      params: {
        status: 'SUCCESS',
        successAction: {
          tag: 'aes',
          message: plaintext,
          description,
          url: null,
          ciphertext: null,
          iv: null,
          decipher: () => null,
        },
        preimage: undefined,
        currencyAmount: '$0.03',
        satAmount: '25 SAT',
        currencyFeeAmount: '$0.00',
        satFeeAmount: '0 SAT',
        destination: 'alice@blink.sv',
        paymentType: 'lightning',
        createdAt: 1747691078,
      },
    } as const;

    await render(
      <ContextForScreen>
        <SuccessAction route={selfCustodialAesRoute} />
      </ContextForScreen>,
    );
    await act(() => {
      jest.advanceTimersByTime(2300);
    });

    expect(screen.getByText(`${plaintext} ${description}`)).toBeTruthy();
  });

  it("renders the sender's note for a regular payment with no success action", async () => {
    const note = 'Dinner split with Alice';
    const regularPaymentRoute = {
      key: 'sendBitcoinCompleted',
      name: 'sendBitcoinCompleted',
      params: {
        status: 'SUCCESS',
        note,
        currencyAmount: '$0.03',
        satAmount: '25 SAT',
        currencyFeeAmount: '$0.00',
        satFeeAmount: '0 SAT',
        destination: 'alice',
        paymentType: 'intraledger',
        createdAt: 1747691078,
      },
    } as const;

    await render(
      <ContextForScreen>
        <SuccessAction route={regularPaymentRoute} />
      </ContextForScreen>,
    );

    await act(() => {
      jest.advanceTimersByTime(2300);
    });

    expect(screen.getByText(LL.SendBitcoinScreen.noteLabel())).toBeTruthy();
    expect(screen.getByText(note)).toBeTruthy();
  });

  it("prefers the success action over the sender's note when both are present", async () => {
    const note = 'Private memo to self';
    const successMessage = 'Thanks for your support.';
    const bothRoute = {
      key: 'sendBitcoinCompleted',
      name: 'sendBitcoinCompleted',
      params: {
        status: 'SUCCESS',
        successAction: {
          tag: 'message',
          description: '',
          url: null,
          message: successMessage,
          ciphertext: null,
          iv: null,
          decipher: () => null,
        },
        note,
        currencyAmount: '$0.03',
        satAmount: '25 SAT',
        currencyFeeAmount: '$0.00',
        satFeeAmount: '0 SAT',
        destination: 'moises',
        paymentType: 'lnurl',
        createdAt: 1747691078,
      },
    } as const;

    await render(
      <ContextForScreen>
        <SuccessAction route={bothRoute} />
      </ContextForScreen>,
    );

    await act(() => {
      jest.advanceTimersByTime(2300);
    });

    expect(screen.getByText(successMessage)).toBeTruthy();
    expect(screen.queryByText(note)).toBeNull();
  });

  it('hides the Note when there is neither a note nor a success action', async () => {
    const noNoteRoute = {
      key: 'sendBitcoinCompleted',
      name: 'sendBitcoinCompleted',
      params: {
        status: 'SUCCESS',
        currencyAmount: '$0.03',
        satAmount: '25 SAT',
        currencyFeeAmount: '$0.00',
        satFeeAmount: '0 SAT',
        destination: 'bob',
        paymentType: 'onchain',
        createdAt: 1747691078,
      },
    } as const;

    await render(
      <ContextForScreen>
        <SuccessAction route={noNoteRoute} />
      </ContextForScreen>,
    );

    await act(() => {
      jest.advanceTimersByTime(2300);
    });

    expect(screen.queryByText(LL.SendBitcoinScreen.noteLabel())).toBeNull();
  });

  it('treats a whitespace-only note as empty and hides the Note', async () => {
    const whitespaceNoteRoute = {
      key: 'sendBitcoinCompleted',
      name: 'sendBitcoinCompleted',
      params: {
        status: 'SUCCESS',
        note: '   ',
        currencyAmount: '$0.03',
        satAmount: '25 SAT',
        currencyFeeAmount: '$0.00',
        satFeeAmount: '0 SAT',
        destination: 'carol',
        paymentType: 'intraledger',
        createdAt: 1747691078,
      },
    } as const;

    await render(
      <ContextForScreen>
        <SuccessAction route={whitespaceNoteRoute} />
      </ContextForScreen>,
    );

    await act(() => {
      jest.advanceTimersByTime(2300);
    });

    expect(screen.queryByText(LL.SendBitcoinScreen.noteLabel())).toBeNull();
  });

  describe('transaction time', () => {
    it('renders the time as a wall-clock date', async () => {
      await render(
        <ContextForScreen>
          <SuccessAction route={timedRoute} />
        </ContextForScreen>,
      );

      await act(() => {
        jest.advanceTimersByTime(2300);
      });

      expect(screen.getByText(LL.SendBitcoinScreen.time())).toBeTruthy();
      expect(screen.getByText(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/)).toBeTruthy();
    });

    it('hides the time row when the payment carries no timestamp', async () => {
      const untimedRoute = {
        ...timedRoute,
        params: { ...timedRoute.params, createdAt: undefined },
      } as const;

      await render(
        <ContextForScreen>
          <SuccessAction route={untimedRoute} />
        </ContextForScreen>,
      );

      await act(() => {
        jest.advanceTimersByTime(2300);
      });

      expect(screen.queryByText(LL.SendBitcoinScreen.time())).toBeNull();
    });
  });

  describe('payment type', () => {
    it('hides the type row when the payment carries no type', async () => {
      const untypedRoute = {
        ...timedRoute,
        params: { ...timedRoute.params, paymentType: undefined },
      } as const;

      await render(
        <ContextForScreen>
          <SuccessAction route={untypedRoute} />
        </ContextForScreen>,
      );

      await act(() => {
        jest.advanceTimersByTime(2300);
      });

      expect(screen.queryByText(LL.SendBitcoinScreen.type())).toBeNull();
    });
  });

  describe('receipt actions', () => {
    it('goes back to the home stack from the close button', async () => {
      await render(
        <ContextForScreen>
          <SuccessAction route={timedRoute} />
        </ContextForScreen>,
      );

      await act(() => {
        jest.advanceTimersByTime(2300);
      });

      await fireEvent.press(screen.getByTestId('close'));

      expect(mockPopToTop).toHaveBeenCalledTimes(1);
    });

    it('shares the receipt from the share button', async () => {
      await render(
        <ContextForScreen>
          <SuccessAction route={timedRoute} />
        </ContextForScreen>,
      );

      await act(() => {
        jest.advanceTimersByTime(2300);
      });

      await fireEvent.press(screen.getByText(LL.common.share()));

      expect(mockCaptureAndShare).toHaveBeenCalled();
    });

    it('drops the close button out of the capture while sharing', async () => {
      screenshotState.isTakingScreenshot = true;

      await render(
        <ContextForScreen>
          <SuccessAction route={timedRoute} />
        </ContextForScreen>,
      );

      await act(() => {
        jest.advanceTimersByTime(2300);
      });

      expect(screen.queryByTestId('close')).toBeNull();
    });
  });

  describe('dismiss after a stale background trip', () => {
    beforeEach(() => {
      mockAppStateCurrentState = 'active';
      mockAppStateListeners.length = 0;
      mockFocusListeners.length = 0;
    });

    it('dismisses to home when returning from a stale background trip', async () => {
      await renderSuccess();

      await triggerAppStateChange('background');
      await advanceTime(STALE_TRIP_MS);
      expect(mockPopToTop).not.toHaveBeenCalled();

      await triggerAppStateChange('active');

      expect(mockPopToTop).toHaveBeenCalledTimes(1);
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('dismisses when the stale trip started through the iOS inactive state', async () => {
      await renderSuccess();

      await triggerAppStateChange('inactive');
      await triggerAppStateChange('background');
      await advanceTime(STALE_TRIP_MS);
      await triggerAppStateChange('active');

      expect(mockPopToTop).toHaveBeenCalledTimes(1);
    });

    it('keeps the receipt on a quick background trip', async () => {
      await renderSuccess();

      await triggerAppStateChange('background');
      await advanceTime(QUICK_TRIP_MS);
      await triggerAppStateChange('active');

      expect(mockPopToTop).not.toHaveBeenCalled();
    });

    it('dismisses on a stale trip that follows a quick one', async () => {
      /** The quick return clears the recorded departure, and a departure it failed to clear
       *  would measure the second trip from the first one and dismiss for the wrong reason. */
      await renderSuccess();

      await triggerAppStateChange('background');
      await advanceTime(QUICK_TRIP_MS);
      await triggerAppStateChange('active');
      expect(mockPopToTop).not.toHaveBeenCalled();

      await triggerAppStateChange('background');
      await advanceTime(STALE_TRIP_MS);
      await triggerAppStateChange('active');

      expect(mockPopToTop).toHaveBeenCalledTimes(1);
    });

    it('dismisses on a stale return taken during the success icon phase', async () => {
      /** The hook is live behind the icon too, so a trip taken before the receipt is drawn
       *  has to land on Home rather than finish the animation onto a stale receipt. */
      await renderSuccess();

      await triggerAppStateChange('background');
      travelWithoutTimers(STALE_TRIP_MS);
      await triggerAppStateChange('active');

      expect(screen.getByTestId('Success Text')).toBeTruthy();
      expect(mockPopToTop).toHaveBeenCalledTimes(1);
    });

    it('does not dismiss while the app stays in the foreground', async () => {
      await renderSuccess();

      await triggerAppStateChange('inactive');
      await advanceTime(STALE_TRIP_MS);
      await triggerAppStateChange('active');

      expect(mockPopToTop).not.toHaveBeenCalled();
    });

    it('does not dismiss while the screen is covered by another screen', async () => {
      await renderSuccess();
      mockIsFocused.mockReturnValue(false);

      await triggerAppStateChange('background');
      await advanceTime(STALE_TRIP_MS);
      await triggerAppStateChange('active');

      expect(mockPopToTop).not.toHaveBeenCalled();
    });

    it('dismisses a covered receipt once the screen over it goes away', async () => {
      /** Skipping the dismissal outright would strand the receipt for the rest of the
       *  session, which is the case this screen exists to avoid. */
      await renderSuccess();
      mockIsFocused.mockReturnValue(false);

      await triggerAppStateChange('background');
      await advanceTime(STALE_TRIP_MS);
      await triggerAppStateChange('active');

      mockIsFocused.mockReturnValue(true);
      await triggerFocus();

      expect(mockPopToTop).toHaveBeenCalledTimes(1);
    });

    it('spends the held dismissal on the first focus only', async () => {
      await renderSuccess();
      mockIsFocused.mockReturnValue(false);

      await triggerAppStateChange('background');
      await advanceTime(STALE_TRIP_MS);
      await triggerAppStateChange('active');

      mockIsFocused.mockReturnValue(true);
      await triggerFocus();
      await triggerFocus();

      expect(mockPopToTop).toHaveBeenCalledTimes(1);
    });

    it('stays put when the screen regains focus with no stale trip behind it', async () => {
      await renderSuccess();

      await triggerFocus();

      expect(mockPopToTop).not.toHaveBeenCalled();
    });

    it('does not dismiss when mounted while the app was already backgrounded', async () => {
      /** The screen never reads AppState.currentState, so what carries this case is the
       *  absence of a preceding "background" event rather than the state set here. */
      mockAppStateCurrentState = 'background';
      await renderSuccess();

      await advanceTime(STALE_TRIP_MS);
      await triggerAppStateChange('active');

      expect(mockPopToTop).not.toHaveBeenCalled();
    });

    it('pops from inside the app state event, before the resume lock can cover it', async () => {
      /** Ordering contract with AppStateWrapper: its relock awaits the keystore, so this
       *  listener runs first and still finds the receipt focused. Were the pop deferred to
       *  a later tick, the unlock screen would already be over it and the dismissal would
       *  be held back to a focus that only arrives once the user has unlocked. */
      await renderSuccess();

      await triggerAppStateChange('background');
      await advanceTime(STALE_TRIP_MS);
      mockAppStateListeners[0]('active');

      expect(mockPopToTop).toHaveBeenCalledTimes(1);
    });

    it('removes its listeners on unmount', async () => {
      await renderSuccess();
      expect(mockAppStateListeners).toHaveLength(1);
      expect(mockFocusListeners).toHaveLength(1);

      await screen.unmount();

      expect(mockAppStateListeners).toHaveLength(0);
      expect(mockFocusListeners).toHaveLength(0);
    });
  });

  describe('ViewShot background color for screenshot', () => {
    it('has white background in light mode for screenshot capture', async () => {
      await render(
        <ContextForScreenWithTheme mode="light">
          <SuccessAction route={timedRoute} />
        </ContextForScreenWithTheme>,
      );

      await act(() => {
        jest.advanceTimersByTime(2300);
      });

      const viewShot = await waitFor(async () => screen.findByTestId('view-shot'));
      expect(viewShot.props.style).toMatchObject({
        backgroundColor: light.backgroundDefault,
      });
    });

    it('has dark background in dark mode for screenshot capture', async () => {
      await render(
        <ContextForScreenWithTheme mode="dark">
          <SuccessAction route={timedRoute} />
        </ContextForScreenWithTheme>,
      );

      await act(() => {
        jest.advanceTimersByTime(2300);
      });

      const viewShot = await waitFor(async () => screen.findByTestId('view-shot'));
      expect(viewShot.props.style).toMatchObject({
        backgroundColor: dark.backgroundDefault,
      });
    });
  });
});

describe('SendBitcoinCompletedScreen after Sent', () => {
  beforeEach(() => {
    loadLocale('en');
  });

  it('opens straight on the receipt when review already played Sent', async () => {
    const receiptAfterSentRoute = {
      key: 'sendBitcoinCompleted',
      name: 'sendBitcoinCompleted',
      params: {
        status: 'SUCCESS',
        hasShownSuccess: true,
        currencyAmount: '$0.03',
        satAmount: '25 SAT',
        currencyFeeAmount: '$0.00',
        satFeeAmount: '0 SAT',
        destination: 'alice',
        paymentType: 'intraledger',
        createdAt: 1747691078,
      },
    } as const;

    await render(
      <ContextForScreen>
        <MockedScreen route={receiptAfterSentRoute} />
      </ContextForScreen>,
    );

    expect(screen.queryByTestId('Success Text')).toBeNull();
    expect(screen.getByText(receiptAfterSentRoute.params.destination)).toBeTruthy();
    expect(screen.getByText(i18nObject('en').common.share())).toBeTruthy();
  });
});

/** A success action is read, not pressed. Its URL is a text link with no icon, which
 *  does not make the field a press target, so the field keeps the static grey7
 *  (blink-wip#1871, blink-wip#1309). */
describe('SendBitcoinCompletedScreen success action surface', () => {
  const urlRoute = {
    key: 'sendBitcoinCompleted',
    name: 'sendBitcoinCompleted',
    params: {
      status: 'SUCCESS',
      successAction: {
        tag: 'url',
        description: null,
        url: 'https://es.blink.sv',
        message: null,
        ciphertext: null,
        iv: null,
        decipher: () => null,
      },
      currencyAmount: '$0.03',
      satAmount: '25 SAT',
      currencyFeeAmount: '$0.00',
      satFeeAmount: '0 SAT',
      destination: 'moises',
      paymentType: 'lightning',
      createdAt: 1747691078,
    },
  } as const;

  const modes = [
    { mode: 'light', grey7: light.grey7 },
    { mode: 'dark', grey7: dark.grey7 },
  ] as const;

  modes.forEach(({ mode, grey7 }) => {
    it(`paints a URL success action on the static grey7 in ${mode} mode`, async () => {
      await render(
        <ContextForScreenWithTheme mode={mode}>
          <SuccessAction route={urlRoute} />
        </ContextForScreenWithTheme>,
      );

      await act(() => {
        jest.advanceTimersByTime(2300);
      });

      const url = await waitFor(() => screen.findByText(urlRoute.params.successAction.url));
      expect(surfaceColor(url)).toBe(grey7);
    });
  });
});
